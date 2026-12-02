import { useCallback, useEffect, useRef, useState } from "react";
import { useServerFn } from "@tanstack/react-start";
import { Room, RoomEvent, Track, VideoPresets, createLocalTracks, type LocalTrack } from "livekit-client";
import { supabase } from "@/integrations/supabase/client";
import { getBroadcastPublishToken } from "@/lib/broadcast-livekit.functions";
import type { BroadcastStudioState } from "@/lib/broadcast-studio";
import { toast } from "sonner";

export type CameraFacing = "environment" | "user";

export function useLiveBroadcast({
  sessionId,
  userId,
  allowSponsor,
  stateRef,
}: {
  sessionId: string;
  userId: string | undefined;
  allowSponsor: boolean;
  stateRef: React.MutableRefObject<BroadcastStudioState>;
}) {
  const requestPublishToken = useServerFn(getBroadcastPublishToken);

  const [cameraActive, setCameraActive] = useState(false);
  const [cameraStream, setCameraStream] = useState<MediaStream | null>(null);
  const [facing, setFacing] = useState<CameraFacing>("environment");
  const [micOn, setMicOn] = useState(true);
  const [zoom, setZoom] = useState(1);
  const [isLive, setIsLive] = useState(false);
  const [connecting, setConnecting] = useState(false);
  const [viewerCount, setViewerCount] = useState(0);
  const [recording, setRecording] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const roomRef = useRef<Room | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const recorderRef = useRef<MediaRecorder | null>(null);
  const chunksRef = useRef<Blob[]>([]);

  const stopStreamTracks = (stream: MediaStream | null) => {
    stream?.getTracks().forEach((t) => t.stop());
  };

  const syncViewerCount = (room: Room) => {
    setViewerCount(room.remoteParticipants.size);
  };

  const acquireCamera = useCallback(async (nextFacing: CameraFacing, withAudio: boolean) => {
    setError(null);
    if (typeof navigator === "undefined" || !navigator.mediaDevices?.getUserMedia) {
      setError("Camera access is not supported in this browser.");
      return null;
    }
    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        video: {
          facingMode: { ideal: nextFacing },
          width: { ideal: 1280 },
          height: { ideal: 720 },
        },
        audio: withAudio
          ? { echoCancellation: true, noiseSuppression: true, autoGainControl: true }
          : false,
      });
      stopStreamTracks(streamRef.current);
      streamRef.current = stream;
      setCameraStream(stream);
      setCameraActive(true);
      setFacing(nextFacing);
      return stream;
    } catch (err) {
      const msg = err instanceof Error && /denied|permission/i.test(err.message)
        ? "Allow camera & microphone access in iPhone/browser settings to broadcast."
        : "Could not start the camera. Check permissions and try again.";
      setError(msg);
      toast.error(msg);
      return null;
    }
  }, []);

  const startCameraPreview = useCallback(async (nextFacing: CameraFacing = facing) => {
    return acquireCamera(nextFacing, true);
  }, [acquireCamera, facing]);

  const stopCameraPreview = useCallback(() => {
    stopStreamTracks(streamRef.current);
    streamRef.current = null;
    setCameraStream(null);
    setCameraActive(false);
  }, []);

  const startScreenShare = useCallback(async () => {
    setError(null);
    if (typeof navigator === "undefined" || !navigator.mediaDevices?.getDisplayMedia) {
      toast.error("Screen capture is available on desktop browsers; use your iPhone camera on mobile.");
      return;
    }
    try {
      const screen = await navigator.mediaDevices.getDisplayMedia({ video: true, audio: true });
      stopStreamTracks(streamRef.current);
      streamRef.current = screen;
      setCameraStream(screen);
      setCameraActive(true);
      if (roomRef.current && isLive) {
        const videoTrack = screen.getVideoTracks()[0];
        if (videoTrack) {
          for (const pub of roomRef.current.localParticipant.videoTrackPublications.values()) {
            if (pub.track) await roomRef.current.localParticipant.unpublishTrack(pub.track);
          }
          await roomRef.current.localParticipant.publishTrack(videoTrack, { source: Track.Source.Camera });
        }
      }
      toast.success("Screen feed loaded into studio");
    } catch {
      // User cancelled screen picker.
    }
  }, [isLive]);

  const flipCamera = useCallback(async () => {
    const next: CameraFacing = facing === "environment" ? "user" : "environment";
    const stream = await acquireCamera(next, true);
    if (!stream) return;
    stream.getAudioTracks().forEach((t) => { t.enabled = micOn; });
    if (roomRef.current && isLive) {
      const videoTrack = stream.getVideoTracks()[0];
      if (videoTrack) {
        for (const pub of roomRef.current.localParticipant.videoTrackPublications.values()) {
          if (pub.track) await roomRef.current.localParticipant.unpublishTrack(pub.track);
        }
        await roomRef.current.localParticipant.publishTrack(videoTrack, { source: Track.Source.Camera });
      }
    }
  }, [facing, acquireCamera, micOn, isLive]);

  const toggleMic = useCallback(() => {
    setMicOn((prev) => {
      const next = !prev;
      streamRef.current?.getAudioTracks().forEach((t) => { t.enabled = next; });
      if (roomRef.current) {
        void roomRef.current.localParticipant.setMicrophoneEnabled(next).catch(() => undefined);
      }
      return next;
    });
  }, []);

  const persistBroadcastState = useCallback(async (nextState: BroadcastStudioState, status: "live" | "ended" = "live") => {
    if (!userId) return;
    const title = `${nextState.home.name} vs ${nextState.away.name}`;
    await supabase.from("live_broadcasts").upsert(
      {
        session_id: sessionId,
        host_id: userId,
        title,
        status,
        allow_sponsor: allowSponsor,
        state: nextState as never,
        updated_at: new Date().toISOString(),
        ...(status === "ended" ? { ended_at: new Date().toISOString() } : { ended_at: null }),
      },
      { onConflict: "session_id" },
    );
  }, [sessionId, userId, allowSponsor]);

  const goLive = useCallback(async () => {
    if (!userId || connecting || isLive) return;
    setConnecting(true);
    setError(null);
    try {
      let stream = streamRef.current;
      if (!stream || stream.getTracks().every((t) => t.readyState === "ended")) {
        stream = await acquireCamera(facing, true);
      }
      const tokenRes = await requestPublishToken({ data: { sessionId } });
      if (!tokenRes.ok) {
        throw new Error(tokenRes.error);
      }

      const room = new Room({ adaptiveStream: true, dynacast: true });
      room.on(RoomEvent.ParticipantConnected, () => syncViewerCount(room));
      room.on(RoomEvent.ParticipantDisconnected, () => syncViewerCount(room));
      room.on(RoomEvent.Disconnected, () => {
        setIsLive(false);
        setViewerCount(0);
      });

      await room.connect(tokenRes.url, tokenRes.token);

      if (stream) {
        const videoTrack = stream.getVideoTracks()[0];
        const audioTrack = stream.getAudioTracks()[0];
        if (videoTrack) {
          await room.localParticipant.publishTrack(videoTrack, {
            source: Track.Source.Camera,
            videoEncoding: VideoPresets.h720.encoding,
          });
        }
        if (audioTrack) {
          audioTrack.enabled = micOn;
          await room.localParticipant.publishTrack(audioTrack, { source: Track.Source.Microphone });
        }
      } else {
        const tracks: LocalTrack[] = await createLocalTracks({
          audio: micOn,
          video: { facingMode: facing, resolution: VideoPresets.h720.resolution },
        });
        for (const t of tracks) await room.localParticipant.publishTrack(t);
      }

      roomRef.current = room;
      syncViewerCount(room);
      await persistBroadcastState(stateRef.current, "live");
      setIsLive(true);
      toast.success("You are LIVE directly from MaScores!");
    } catch (err) {
      const msg = err instanceof Error ? err.message : "Could not start live broadcast.";
      setError(msg);
      toast.error(msg);
    } finally {
      setConnecting(false);
    }
  }, [userId, connecting, isLive, acquireCamera, facing, requestPublishToken, sessionId, micOn, persistBroadcastState, stateRef]);

  const stopLive = useCallback(async () => {
    try {
      if (roomRef.current) {
        await roomRef.current.disconnect();
        roomRef.current = null;
      }
      await persistBroadcastState(stateRef.current, "ended");
      setIsLive(false);
      setViewerCount(0);
      toast.success("Live broadcast ended");
    } catch {
      setIsLive(false);
    }
  }, [persistBroadcastState, stateRef]);

  const toggleRecording = useCallback(() => {
    if (recording && recorderRef.current) {
      recorderRef.current.stop();
      setRecording(false);
      return;
    }
    const stream = streamRef.current;
    if (!stream) {
      toast.error("Turn on the live camera first to record a clip.");
      return;
    }
    if (typeof MediaRecorder === "undefined") {
      toast.error("In-app video recording is not supported on this device browser.");
      return;
    }
    try {
      const mime = MediaRecorder.isTypeSupported("video/mp4")
        ? "video/mp4"
        : MediaRecorder.isTypeSupported("video/webm;codecs=vp8,opus")
          ? "video/webm;codecs=vp8,opus"
          : "video/webm";
      const rec = new MediaRecorder(stream, { mimeType: mime });
      chunksRef.current = [];
      rec.ondataavailable = (e) => { if (e.data.size > 0) chunksRef.current.push(e.data); };
      rec.onstop = () => {
        const blob = new Blob(chunksRef.current, { type: mime });
        const url = URL.createObjectURL(blob);
        const a = document.createElement("a");
        a.href = url;
        a.download = `mascores-broadcast-${Date.now()}.${mime.includes("mp4") ? "mp4" : "webm"}`;
        a.click();
        window.setTimeout(() => URL.revokeObjectURL(url), 5000);
        toast.success("Broadcast clip saved");
      };
      rec.start(1000);
      recorderRef.current = rec;
      setRecording(true);
      toast.success("Recording started");
    } catch {
      toast.error("Could not start video recording on this device.");
    }
  }, [recording]);

  useEffect(() => {
    return () => {
      if (recorderRef.current && recorderRef.current.state !== "inactive") {
        try { recorderRef.current.stop(); } catch { /* ignore */ }
      }
      if (roomRef.current) {
        void roomRef.current.disconnect();
      }
      stopStreamTracks(streamRef.current);
    };
  }, []);

  return {
    cameraActive,
    cameraStream,
    facing,
    micOn,
    zoom,
    setZoom,
    isLive,
    connecting,
    viewerCount,
    recording,
    error,
    startCameraPreview,
    stopCameraPreview,
    startScreenShare,
    flipCamera,
    toggleMic,
    goLive,
    stopLive,
    toggleRecording,
    persistBroadcastState,
  };
}
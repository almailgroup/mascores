import { useQuery } from "@tanstack/react-query";
import { supabase } from "@/lib/db";

/** Thumbnails for privately stored photos, opened through short-lived links only the allowed viewer can create. */
export function PrivatePhotos({ bucket, paths, className = "" }: { bucket: string; paths: string[] | null | undefined; className?: string }) {
  const list = paths ?? [];
  const urls = useQuery({
    enabled: list.length > 0,
    queryKey: ["private-photos", bucket, list.join("|")],
    staleTime: 20 * 60_000,
    queryFn: async () => {
      const { data } = await supabase.storage.from(bucket).createSignedUrls(list, 60 * 30);
      return (data ?? []).map((item) => item.signedUrl).filter((url): url is string => Boolean(url));
    },
  });
  if (list.length === 0 || !urls.data?.length) return null;
  return (
    <div className={`flex flex-wrap gap-2 ${className}`}>
      {urls.data.map((url) => (
        <a key={url} href={url} target="_blank" rel="noreferrer" className="block h-20 w-20 overflow-hidden rounded-xl border border-border bg-muted">
          <img src={url} alt="Attached photo" loading="lazy" className="h-full w-full object-cover" />
        </a>
      ))}
    </div>
  );
}

/** Uploads images to a private bucket folder and returns the stored paths. */
export async function uploadPrivatePhotos(bucket: string, folder: string, files: File[]): Promise<string[]> {
  const out: string[] = [];
  for (const file of files) {
    if (!file.type.startsWith("image/")) continue;
    const ext = (file.name.split(".").pop() ?? "jpg").toLowerCase().replace(/[^a-z0-9]/g, "") || "jpg";
    const path = `${folder}/${crypto.randomUUID()}.${ext}`;
    const { error } = await supabase.storage.from(bucket).upload(path, file, { contentType: file.type });
    if (error) throw new Error(error.message);
    out.push(path);
  }
  return out;
}

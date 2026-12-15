import { useEffect } from "react";
import { Toaster as Sonner, toast } from "sonner";

type ToasterProps = React.ComponentProps<typeof Sonner>;

/**
 * App-wide confirmations ("Match alerts on", "Saved"…). They sit at the top, clear of the
 * bottom tab bar, as a compact glass pill, and disappear as soon as they are tapped.
 */
const Toaster = ({ ...props }: ToasterProps) => {
  useEffect(() => {
    const onClick = (event: MouseEvent) => {
      const target = event.target as Element | null;
      if (!target?.closest("[data-sonner-toast]") || target.closest("button, a")) return;
      toast.dismiss();
    };
    document.addEventListener("click", onClick);
    return () => document.removeEventListener("click", onClick);
  }, []);
  const offset = { top: "calc(var(--sa-top, 0px) + 12px)" };
  return (
    <Sonner
      className="toaster group"
      position="top-center"
      offset={offset}
      mobileOffset={offset}
      visibleToasts={2}
      duration={2600}
      toastOptions={{
        classNames: {
          toast: "mas-toast group toast",
          title: "mas-toast-title",
          description: "mas-toast-description",
          actionButton: "group-[.toast]:bg-primary group-[.toast]:text-primary-foreground",
          cancelButton: "group-[.toast]:bg-muted group-[.toast]:text-muted-foreground",
        },
      }}
      {...props}
    />
  );
};

export { Toaster };

import { useMemo } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';

interface NavigateOptions {
  scroll?: boolean;
}

/** Minimal next/navigation equivalent for the HashRouter-backed Pages build. */
export function usePathname(): string {
  return useLocation().pathname;
}

export function useRouter() {
  const navigate = useNavigate();
  return useMemo(
    () => ({
      push(href: string, options?: NavigateOptions) {
        navigate(href, { preventScrollReset: options?.scroll === false });
      },
      replace(href: string, options?: NavigateOptions) {
        navigate(href, { replace: true, preventScrollReset: options?.scroll === false });
      },
      back() {
        navigate(-1);
      },
      forward() {
        navigate(1);
      },
      refresh() {
        window.location.reload();
      },
      prefetch() {
        // All pages are already in the static bundle.
      },
    }),
    [navigate],
  );
}

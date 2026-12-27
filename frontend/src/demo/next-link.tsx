import type { AnchorHTMLAttributes, Ref } from 'react';
import { Link as RouterLink } from 'react-router-dom';

type NextLinkProps = Omit<AnchorHTMLAttributes<HTMLAnchorElement>, 'href'> & {
  href: string;
  scroll?: boolean;
};

/**
 * next/link drop-in for the HashRouter build. React Router adds the `#/`
 * prefix itself; the base path of the GitHub Pages site stays untouched.
 */
export default function NextLink({
  href,
  scroll: _scroll,
  ref,
  ...props
}: NextLinkProps & { ref?: Ref<HTMLAnchorElement> }) {
  return <RouterLink ref={ref} to={href} {...props} />;
}

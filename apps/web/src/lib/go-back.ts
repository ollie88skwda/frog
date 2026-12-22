import { useNavigate } from "react-router";

/** Back for a page with more than one way in: the page you came from, or
 *  `fallback` when it was opened straight from a link. */
export function useGoBack(fallback: string): () => void {
  const navigate = useNavigate();
  return () => {
    // react-router keeps its own position in history.state.idx; 0 = first page.
    if ((window.history.state?.idx ?? 0) > 0) navigate(-1);
    else navigate(fallback, { replace: true });
  };
}

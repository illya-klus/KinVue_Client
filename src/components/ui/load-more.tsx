import { Notice } from "./states";

/** "Load more" for cursor lists; shows the error with a retry instead of dropping rows. */
export function LoadMore({ page }: { page: { hasMore: boolean; loading: boolean; error: string | null; more: () => unknown } }) {
  if (page.error) {
    return (
      <Notice tone="err" title={page.error}>
        <div className="acts">
          <button type="button" className="btn btn-ghost btn-sm" onClick={() => page.more()}>
            Try again
          </button>
        </div>
      </Notice>
    );
  }
  if (!page.hasMore) return null;
  return (
    <div className="load-more">
      <button
        type="button"
        className={`btn btn-ghost${page.loading ? " is-busy" : ""}`}
        disabled={page.loading}
        onClick={() => page.more()}
      >
        Load more
      </button>
    </div>
  );
}


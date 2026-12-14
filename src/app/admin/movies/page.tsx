"use client";

import Link from "next/link";
import { useState, type FormEvent } from "react";
import { useRouter } from "next/navigation";
import { RequireAdmin } from "@/components/auth/require-admin";
import { Icon } from "@/components/ui/icons";
import { Notice } from "@/components/ui/states";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/**
 * Films list. The API has no admin list endpoint yet (DESIGN.md §10.3 item 4),
 * so this page offers what works today: create a film, or open one by its
 * editor link or id (copied from the film's page or a previous session).
 */
export default function AdminMoviesPage() {
  return (
    <RequireAdmin>
      <Films />
    </RequireAdmin>
  );
}

function Films() {
  const router = useRouter();
  const [value, setValue] = useState("");
  const [error, setError] = useState<string | null>(null);

  function open(event: FormEvent) {
    event.preventDefault();
    const id = value.trim().match(/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/i)?.[0];
    if (!id || !UUID.test(id)) {
      setError("Paste the film's link or id.");
      return;
    }
    router.push(`/admin/movies/${id}/edit`);
  }

  return (
    <div className="page">
      <div className="ph">
        <h1 className="h1">Films</h1>
        <Link className="btn btn-primary" href="/admin/movies/new">
          <Icon name="plus" />
          New film
        </Link>
      </div>
      <Notice title="The film list isn't available yet">
        The API doesn&apos;t list films for admins. Published films open from Search (Edit on the film page); drafts open by link.
      </Notice>
      <form onSubmit={open} noValidate className="field" style={{ marginTop: 24, maxWidth: 560 }}>
        <label htmlFor="open-film">Open a film</label>
        <div style={{ display: "flex", gap: 8 }}>
          <input
            id="open-film"
            className="input"
            placeholder="Film link or id"
            aria-invalid={error ? true : undefined}
            aria-describedby={error ? "open-film-err" : undefined}
            value={value}
            onChange={(e) => setValue(e.target.value)}
          />
          <button type="submit" className="btn btn-ghost">
            Open
          </button>
        </div>
        {error ? (
          <p className="error" id="open-film-err">
            <Icon name="alert" />
            {error}
          </p>
        ) : null}
      </form>
    </div>
  );
}

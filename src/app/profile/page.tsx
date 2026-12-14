"use client";

import { FormEvent, KeyboardEvent, useEffect, useState } from "react";
import { RequireAuth } from "@/components/auth/require-auth";
import { Avatar } from "@/components/ui/avatar";
import { Field } from "@/components/ui/field";
import { Icon } from "@/components/ui/icons";
import { Notice } from "@/components/ui/states";
import { useToast } from "@/components/ui/toast";
import { fetchProfile, updateProfile } from "@/lib/api/users";
import { describeError } from "@/lib/gateway/errors";
import { useLoad } from "@/lib/hooks/use-load";
import { usePeople } from "@/lib/people/people-context";

export default function ProfilePage() {
  return (
    <RequireAuth>
      <Profile />
    </RequireAuth>
  );
}

const joined = new Intl.DateTimeFormat("en-GB", { month: "long", year: "numeric" });

function Profile() {
  const toast = useToast();
  const people = usePeople();
  const profile = useLoad((signal) => fetchProfile(signal), [], { fallbackError: "Couldn't load your profile." });
  const [name, setName] = useState("");
  const [avatar, setAvatar] = useState("");
  const [genres, setGenres] = useState<string[]>([]);
  const [genreInput, setGenreInput] = useState("");
  const [languages, setLanguages] = useState("");
  const [autoplay, setAutoplay] = useState(false);
  const [errors, setErrors] = useState<{ name?: string; avatar?: string }>({});
  const [saveError, setSaveError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    const p = profile.data;
    if (!p) return;
    setName(p.displayName ?? "");
    setAvatar(p.avatarUrl ?? "");
    setGenres(p.preferences?.genres ?? []);
    setLanguages((p.preferences?.languages ?? []).join(", "));
    setAutoplay(p.preferences?.autoplay ?? false);
  }, [profile.data]);

  if (profile.error && !profile.data) {
    return (
      <div className="page">
        <Notice
          tone="err"
          title={profile.error}
          actions={
            <button type="button" className="btn btn-ghost btn-sm" onClick={profile.reload}>
              <Icon name="retry" />
              Try again
            </button>
          }
        />
      </div>
    );
  }
  if (!profile.data) {
    return (
      <div className="page" role="status" aria-label="Loading profile">
        <div className="sk" style={{ height: 96, width: 96, borderRadius: "50%" }} />
      </div>
    );
  }

  const p = profile.data;
  const id = p.userId ?? p.id ?? p.username;
  const created = p.createdAt && Number.isFinite(Date.parse(p.createdAt)) ? joined.format(new Date(p.createdAt)) : null;

  function addGenre(event: KeyboardEvent<HTMLInputElement>) {
    if (event.key !== "Enter" && event.key !== ",") return;
    event.preventDefault();
    const value = genreInput.trim();
    if (value && !genres.some((g) => g.toLowerCase() === value.toLowerCase())) setGenres([...genres, value]);
    setGenreInput("");
  }

  async function onSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setSaveError(null);
    const next: typeof errors = {};
    if (!name.trim()) next.name = "Name can't be empty.";
    const link = avatar.trim();
    if (link && !/^https:\/\/[^\s]+$/i.test(link)) next.avatar = "Use a link that starts with https://";
    setErrors(next);
    if (next.name || next.avatar) {
      event.currentTarget.querySelector<HTMLInputElement>("[aria-invalid=true]")?.focus();
      return;
    }
    const pending = genreInput.trim();
    const allGenres = pending && !genres.includes(pending) ? [...genres, pending] : genres;
    setBusy(true);
    try {
      const updated = await updateProfile({
        displayName: name.trim(),
        avatarUrl: link || null,
        preferences: {
          genres: allGenres,
          languages: languages
            .split(",")
            .map((l) => l.trim())
            .filter(Boolean),
          autoplay,
        },
      });
      profile.setData(updated);
      people.setMe(updated);
      setGenreInput("");
      toast("Profile saved");
    } catch (err) {
      setSaveError(describeError(err, "Couldn't save your profile."));
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="page">
      <div className="profile">
        <div style={{ display: "grid", gap: 12, justifyItems: "start", alignContent: "start" }}>
          <Avatar
            person={{ id, name: p.displayName || p.username, avatarUrl: p.avatarUrl }}
            size="lg"
            label={`${p.displayName || p.username}'s avatar`}
          />
          <h1 className="h1">{p.displayName || p.username}</h1>
          <p className="meta">
            @{p.username}
            {created ? ` · joined ${created}` : null}
          </p>
        </div>
        <form onSubmit={onSubmit} noValidate>
          <Field label="Name" error={errors.name}>
            {(f) => (
              <input {...f} className="input" maxLength={100} value={name} onChange={(e) => setName(e.target.value)} />
            )}
          </Field>
          <Field label="Photo link" hint="https:// only" error={errors.avatar}>
            {(f) => (
              <input
                {...f}
                className="input"
                type="url"
                placeholder="https://"
                value={avatar}
                onChange={(e) => setAvatar(e.target.value)}
              />
            )}
          </Field>
          <div className="field">
            <span className="label" id="g-l">
              Genres you like
            </span>
            <div className="tokens" role="group" aria-labelledby="g-l">
              {genres.map((g) => (
                <span key={g} className="tok">
                  {g}
                  <button type="button" aria-label={`Remove ${g}`} onClick={() => setGenres(genres.filter((x) => x !== g))}>
                    <Icon name="close" />
                  </button>
                </span>
              ))}
              <input
                aria-label="Add a genre"
                placeholder="Add"
                value={genreInput}
                maxLength={50}
                onChange={(e) => setGenreInput(e.target.value)}
                onKeyDown={addGenre}
              />
            </div>
          </div>
          <Field label="Languages" hint="Comma separated, e.g. uk, en">
            {(f) => <input {...f} className="input" value={languages} onChange={(e) => setLanguages(e.target.value)} />}
          </Field>
          <label className="check">
            <input type="checkbox" checked={autoplay} onChange={(e) => setAutoplay(e.target.checked)} />
            Autoplay
          </label>
          {saveError ? <Notice tone="err" title={saveError} /> : null}
          <div>
            <button className={`btn btn-primary${busy ? " is-busy" : ""}`} type="submit" disabled={busy}>
              Save
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}

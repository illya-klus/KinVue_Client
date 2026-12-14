"use client";

import Link from "next/link";
import { FormEvent, useCallback, useEffect, useRef, useState } from "react";
import { RequireAdmin } from "@/components/auth/require-admin";
import { Field } from "@/components/ui/field";
import { Icon } from "@/components/ui/icons";
import { Notice } from "@/components/ui/states";
import { useToast } from "@/components/ui/toast";
import { createMovie, fetchAdminMovie, publishMovie, scheduleMovie, updateMovie } from "@/lib/api/movies";
import {
  completeMultipartUpload,
  initMultipartUpload,
  refreshUploadParts,
  suggestPartCount,
  uploadFileParts,
  type PartState,
} from "@/lib/api/upload";
import { describeError } from "@/lib/gateway/errors";
import { localDateTimeValue } from "@/lib/format";
import { movieIdOf, type MovieSummary } from "@/lib/types/domain";

const PUB: Record<string, [string, string]> = {
  DRAFT: ["", "Draft"],
  SCHEDULED: ["warn", "Scheduled"],
  PUBLISHED: ["ok", "Published"],
};
const MEDIA: Record<string, [string, string]> = {
  NONE: ["", "No video"],
  UPLOADING: ["warn", "Uploading"],
  UPLOAD_FAILED: ["err", "Upload failed"],
  PROCESSING: ["warn", "Transcoding"],
  PROCESSING_FAILED: ["err", "Transcoding failed"],
  READY: ["ok", "Ready to stream"],
  ABANDONED: ["", "Abandoned"],
};

function Pill({ value }: { value: [string, string] | undefined }) {
  const [tone, label] = value ?? ["", "Unknown"];
  return (
    <span className={`pill ${tone}`}>
      <i />
      {label}
    </span>
  );
}

export function MovieEditor({ movieId, focusUpload = false }: { movieId?: string; focusUpload?: boolean }) {
  return (
    <RequireAdmin>
      <Editor key={movieId ?? "new"} movieId={movieId} focusUpload={focusUpload} />
    </RequireAdmin>
  );
}

type Form = { title: string; description: string; genres: string; minutes: string; poster: string };

function Editor({ movieId, focusUpload }: { movieId?: string; focusUpload: boolean }) {
  const toast = useToast();
  const [id, setId] = useState(movieId);
  const [movie, setMovie] = useState<MovieSummary | null>(null);
  const [form, setForm] = useState<Form>({ title: "", description: "", genres: "", minutes: "", poster: "" });
  const [loadError, setLoadError] = useState<string | null>(null);
  const [loaded, setLoaded] = useState(!movieId);
  const [errors, setErrors] = useState<Partial<Record<keyof Form, string>>>({});
  const [saveError, setSaveError] = useState<string | null>(null);
  const [saved, setSaved] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [reload, setReload] = useState(0);
  const originalSeconds = useRef<number | null>(null);

  const apply = useCallback((data: MovieSummary) => {
    setMovie(data);
    originalSeconds.current = data.durationSeconds ?? null;
    setForm({
      title: data.title,
      description: data.description ?? "",
      genres: (data.genres ?? []).join(", "),
      minutes: data.durationSeconds ? String(Math.round(data.durationSeconds / 60)) : "",
      poster: data.posterKey ?? "",
    });
  }, []);

  useEffect(() => {
    if (!movieId) return;
    const controller = new AbortController();
    setLoadError(null);
    fetchAdminMovie(movieId, controller.signal)
      .then((data) => {
        apply(data);
        setLoaded(true);
      })
      .catch((err: unknown) => {
        if (!controller.signal.aborted) setLoadError(describeError(err, "Couldn't load this film."));
      });
    return () => controller.abort();
  }, [movieId, apply, reload]);

  // While transcoding, check every 10 s so the editor moves on to Publish by itself.
  useEffect(() => {
    if (!id || movie?.mediaStatus !== "PROCESSING") return;
    const timer = setInterval(() => {
      if (document.visibilityState !== "visible") return;
      fetchAdminMovie(id)
        .then((data) => setMovie((m) => ({ ...m, ...data })))
        .catch(() => undefined);
    }, 10_000);
    return () => clearInterval(timer);
  }, [id, movie?.mediaStatus]);

  if (!loaded) {
    return (
      <div className="page">
        {loadError ? (
          <Notice
            tone="err"
            title={loadError}
            actions={
              <button type="button" className="btn btn-ghost btn-sm" onClick={() => setReload((n) => n + 1)}>
                <Icon name="retry" />
                Try again
              </button>
            }
          />
        ) : (
          <div role="status" aria-label="Loading film" className="sk" style={{ height: 44, width: 320 }} />
        )}
      </div>
    );
  }

  const set = (key: keyof Form) => (e: { target: { value: string } }) => setForm((f) => ({ ...f, [key]: e.target.value }));

  async function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setSaveError(null);
    setSaved(null);
    const found: typeof errors = {};
    if (!form.title.trim()) found.title = "Add a title.";
    if (!form.description.trim()) found.description = "Add a description.";
    const genres = form.genres
      .split(",")
      .map((g) => g.trim())
      .filter(Boolean);
    if (!genres.length) found.genres = "Add a genre.";
    const minutes = form.minutes.trim() ? Number(form.minutes) : null;
    if (minutes !== null && (!Number.isInteger(minutes) || minutes < 1)) found.minutes = "Whole minutes, 1 or more.";
    setErrors(found);
    if (Object.keys(found).length) {
      event.currentTarget.querySelector<HTMLElement>("[aria-invalid=true]")?.focus();
      return;
    }
    const unchanged =
      originalSeconds.current !== null && minutes === Math.round(originalSeconds.current / 60);
    const durationSeconds = minutes === null ? null : unchanged ? originalSeconds.current : minutes * 60;
    const body = {
      title: form.title.trim(),
      description: form.description.trim(),
      genres,
      ...(durationSeconds !== null ? { durationSeconds } : id ? { durationSeconds: null } : {}),
      ...(form.poster.trim() ? { posterKey: form.poster.trim() } : id ? { posterKey: null } : {}),
    };
    setBusy(true);
    try {
      const data = id ? await updateMovie(id, body) : await createMovie(body);
      const savedId = movieIdOf(data);
      if (!savedId) throw new Error("The server didn't return the film id.");
      apply(data);
      setSaved(id ? "Movie saved" : "Draft created");
      if (!id) {
        setId(savedId);
        // Update the address without remounting the editor (keeps the "Draft created" state).
        window.history.replaceState(null, "", `/admin/movies/${savedId}/edit`);
      }
    } catch (err) {
      setSaveError(describeError(err, "Couldn't save the film."));
    } finally {
      setBusy(false);
    }
  }

  const pub = movie?.publicationStatus ?? "DRAFT";
  const media = movie?.mediaStatus ?? "NONE";
  const steps: [string, "" | "done" | "active" | "fail"][] = [
    ["Details", id ? "done" : "active"],
    [
      "Upload",
      ["PROCESSING", "READY", "PROCESSING_FAILED"].includes(media)
        ? "done"
        : media === "UPLOAD_FAILED"
          ? "fail"
          : id
            ? "active"
            : "",
    ],
    ["Transcode", media === "READY" ? "done" : media === "PROCESSING" ? "active" : media === "PROCESSING_FAILED" ? "fail" : ""],
    ["Publish", pub === "PUBLISHED" ? "done" : pub === "SCHEDULED" || media === "READY" ? "active" : ""],
  ];

  return (
    <div className="page">
      <Link href="/admin/movies" className="ibtn solid" aria-label="Back to films" data-tip="Films">
        <Icon name="back" />
      </Link>
      <h1 className="h1" style={{ margin: "12px 0 28px" }}>
        {id ? movie?.title || "Film" : "New film"}
      </h1>
      <div className="editor">
        <div style={{ display: "grid", gap: 20 }}>
          <form onSubmit={save} noValidate style={{ display: "grid", gap: 20 }}>
            <Field label="Title" error={errors.title}>
              {(p) => <input {...p} className="input" maxLength={300} value={form.title} onChange={set("title")} />}
            </Field>
            <Field label="Description" error={errors.description}>
              {(p) => <textarea {...p} className="input" rows={5} value={form.description} onChange={set("description")} />}
            </Field>
            <div className="two">
              <Field label="Genres" hint="Comma separated" error={errors.genres}>
                {(p) => <input {...p} className="input" value={form.genres} onChange={set("genres")} />}
              </Field>
              <Field label="Minutes" error={errors.minutes}>
                {(p) => <input {...p} className="input" type="number" min={1} step={1} value={form.minutes} onChange={set("minutes")} />}
              </Field>
            </div>
            <Field label="Poster key" hint="Storage key; posters are not shown yet">
              {(p) => <input {...p} className="input" placeholder="posters/…" value={form.poster} onChange={set("poster")} />}
            </Field>
            {saveError ? <Notice tone="err" title={saveError} /> : null}
            <div style={{ display: "flex", gap: 12, alignItems: "center" }}>
              <button className={`btn btn-primary${busy ? " is-busy" : ""}`} type="submit" disabled={busy}>
                {id ? "Save movie" : "Create draft"}
              </button>
              <span className="meta" role="status">
                {saved}
              </span>
            </div>
          </form>
          <section className="box" aria-labelledby="up-h">
            <h2 id="up-h">Video</h2>
            {id ? (
              <Upload
                movieId={id}
                media={media}
                focus={focusUpload}
                onStatus={(status) => setMovie((m) => (m ? { ...m, mediaStatus: status } : m))}
              />
            ) : (
              <p className="meta">Save the draft first.</p>
            )}
          </section>
          <section className="box" aria-labelledby="pb-h">
            <h2 id="pb-h">Publish</h2>
            {id && movie ? (
              <Publish
                movieId={id}
                movie={movie}
                onChange={(data, message) => {
                  setMovie((m) => ({ ...m, ...data }));
                  toast(message);
                }}
              />
            ) : (
              <p className="meta">Available when the video is ready.</p>
            )}
          </section>
        </div>
        <aside aria-label="Progress">
          <ol className="steps">
            {steps.map(([label, state], i) => (
              <li key={label} className={state}>
                <i>{state === "done" ? <Icon name="check" /> : state === "fail" ? "!" : i + 1}</i>
                {label}
                <span className="sr">
                  {state === "done" ? ", done" : state === "fail" ? ", failed" : state === "active" ? ", current" : ""}
                </span>
              </li>
            ))}
          </ol>
          <p style={{ marginTop: 16, display: "flex", gap: 8, flexWrap: "wrap" }}>
            <Pill value={PUB[pub]} />
            <Pill value={MEDIA[media]} />
          </p>
        </aside>
      </div>
    </div>
  );
}

const ALLOWED = ["video/mp4", "video/quicktime", "video/x-matroska"] as const;
type Session = {
  uploadId: string;
  parts: { partNumber: number; url: string }[];
  completed: { partNumber: number; etag: string }[];
};

function Upload({
  movieId,
  media,
  focus,
  onStatus,
}: {
  movieId: string;
  media: string;
  focus: boolean;
  onStatus: (status: string) => void;
}) {
  const session = useRef<Session | null>(null);
  const fileRef = useRef<HTMLInputElement>(null);
  const [file, setFile] = useState<File | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [failedPart, setFailedPart] = useState<number | null>(null);
  const [states, setStates] = useState<Record<number, PartState>>({});
  const [done, setDone] = useState(false);

  useEffect(() => {
    if (focus) fileRef.current?.focus();
  }, [focus]);

  // Leaving mid-upload loses the browser-side state; warn like any unsaved work.
  useEffect(() => {
    if (!busy) return;
    const warn = (e: BeforeUnloadEvent) => e.preventDefault();
    window.addEventListener("beforeunload", warn);
    return () => window.removeEventListener("beforeunload", warn);
  }, [busy]);

  function choose(next: File | null) {
    session.current = null;
    setStates({});
    setFailedPart(null);
    setError(null);
    if (!next) return setFile(null);
    if (!ALLOWED.includes(next.type as (typeof ALLOWED)[number])) {
      setFile(null);
      setError("Use MP4, QuickTime or Matroska.");
      return;
    }
    if (next.size <= 1_000_000 || next.size > 25_000_000_000) {
      setFile(null);
      setError("The file must be larger than 1 MB and at most 25 GB.");
      return;
    }
    setFile(next);
  }

  async function run() {
    if (!file || busy) return;
    setBusy(true);
    setError(null);
    setFailedPart(null);
    try {
      const contentType = file.type as (typeof ALLOWED)[number];
      const init = session.current
        ? session.current.completed.length === session.current.parts.length
          ? session.current
          : await refreshUploadParts(movieId, session.current.uploadId)
        : await initMultipartUpload(movieId, {
            fileName: file.name,
            contentType,
            fileSizeBytes: file.size,
            partCount: suggestPartCount(file.size),
          });
      session.current = { ...init, completed: session.current?.completed ?? [] };
      onStatus("UPLOADING");
      const parts = await uploadFileParts(
        file,
        init.parts,
        undefined,
        session.current.completed,
        (partNumber, state) => {
          setStates((s) => ({ ...s, [partNumber]: state }));
          if (state === "bad") setFailedPart(partNumber);
        },
      );
      await completeMultipartUpload(movieId, { uploadId: init.uploadId, parts });
      setDone(true);
      onStatus("PROCESSING");
    } catch (err) {
      setError(describeError(err, "Upload failed."));
    } finally {
      setBusy(false);
    }
  }

  const total = session.current?.parts.length ?? (file ? suggestPartCount(file.size) : 0);
  const okCount = session.current?.completed.length ?? 0;
  const percent = total ? Math.round((okCount / total) * 100) : 0;
  const partsBar = total ? (
    <div className="parts" aria-hidden="true">
      {Array.from({ length: total }, (_, i) => (
        <i key={i} className={states[i + 1] ?? ""} />
      ))}
    </div>
  ) : null;

  if (done || media === "PROCESSING") {
    return (
      <>
        <p>
          <Pill value={MEDIA.PROCESSING} />
        </p>
        <p className="meta">Upload complete. You can leave this page; transcoding continues on the server.</p>
      </>
    );
  }
  if (media === "READY") {
    return (
      <p>
        <Pill value={MEDIA.READY} />
      </p>
    );
  }

  return (
    <>
      {media === "PROCESSING_FAILED" ? (
        <Notice tone="err" title="Transcoding failed">
          Upload another file.
        </Notice>
      ) : null}
      <label className="drop" htmlFor="video-file">
        <Icon name="upload" />
        <b>{file ? file.name : "Choose a video"}</b>
        <span className="micro">
          {file ? `${(file.size / 1_000_000).toFixed(1)} MB` : "MP4, MOV, MKV · over 1 MB, up to 25 GB"}
        </span>
        <input
          ref={fileRef}
          id="video-file"
          type="file"
          className="sr"
          aria-label="Video file"
          accept={ALLOWED.join(",")}
          disabled={busy || Boolean(session.current)}
          onChange={(e) => choose(e.target.files?.[0] ?? null)}
        />
      </label>
      {busy ? (
        <>
          <p className="meta tnum">
            <b style={{ color: "var(--text)" }}>{percent}%</b> · keep this tab open
          </p>
          <div className="prog" role="progressbar" aria-label="Upload" aria-valuemin={0} aria-valuemax={100} aria-valuenow={percent}>
            <i style={{ width: `${percent}%` }} />
          </div>
          {partsBar}
        </>
      ) : null}
      {error && !busy ? (
        <Notice tone="err" title={failedPart ? `Part ${failedPart} failed` : error}>
          {failedPart ? `${okCount} of ${total} parts are safe. ${error}` : null}
        </Notice>
      ) : null}
      {!busy && session.current ? partsBar : null}
      {file ? (
        <div style={{ display: "flex", gap: 10, flexWrap: "wrap" }}>
          <button
            type="button"
            className={`btn btn-primary${busy ? " is-busy" : ""}`}
            disabled={busy}
            onClick={() => void run()}
          >
            {session.current ? (
              <>
                <Icon name="retry" />
                Retry unfinished parts
              </>
            ) : (
              "Start upload"
            )}
          </button>
          {session.current && !busy ? (
            <button type="button" className="btn btn-ghost" onClick={() => choose(null)}>
              Choose another file
            </button>
          ) : null}
        </div>
      ) : null}
    </>
  );
}

function Publish({
  movieId,
  movie,
  onChange,
}: {
  movieId: string;
  movie: MovieSummary;
  onChange: (data: MovieSummary, message: string) => void;
}) {
  const [at, setAt] = useState("");
  const [timeError, setTimeError] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const atRef = useRef<HTMLInputElement>(null);
  const ready = movie.mediaStatus === "READY";

  if (movie.publicationStatus === "PUBLISHED") {
    return (
      <>
        <p>
          <Pill value={PUB.PUBLISHED} />
        </p>
        {notice ? <p className="meta" role="status">{notice}</p> : null}
      </>
    );
  }

  async function now() {
    setBusy(true);
    setError(null);
    try {
      const data = await publishMovie(movieId);
      const message = data.message ?? "Published. Search may take a moment to update.";
      setNotice(message);
      onChange(data, "Published");
    } catch (err) {
      setError(describeError(err, "Couldn't publish."));
    } finally {
      setBusy(false);
    }
  }

  async function later() {
    setError(null);
    setTimeError(null);
    const when = new Date(at);
    if (!at || !Number.isFinite(when.getTime()) || when.getTime() <= Date.now()) {
      setTimeError("Choose a time in the future.");
      atRef.current?.focus();
      return;
    }
    setBusy(true);
    try {
      const data = await scheduleMovie(movieId, { publishAt: when.toISOString() });
      onChange(data, "Publication scheduled");
    } catch (err) {
      setError(describeError(err, "Couldn't schedule it."));
    } finally {
      setBusy(false);
    }
  }

  return (
    <>
      {ready ? null : <p className="meta">Available when the video is ready.</p>}
      <div style={{ display: "flex", gap: 10, flexWrap: "wrap", alignItems: "end" }}>
        <button type="button" className="btn btn-primary" disabled={!ready || busy} onClick={() => void now()}>
          Publish now
        </button>
        <Field label="Or at" error={timeError}>
          {(p) => (
            <input
              {...p}
              ref={atRef}
              className="input"
              type="datetime-local"
              min={localDateTimeValue(new Date(Date.now() + 60_000))}
              disabled={!ready || busy}
              value={at}
              onChange={(e) => setAt(e.target.value)}
            />
          )}
        </Field>
        <button type="button" className="btn btn-ghost" disabled={!ready || busy} onClick={() => void later()}>
          Schedule
        </button>
      </div>
      {movie.publicationStatus === "SCHEDULED" && movie.publishAt ? (
        <p>
          <span className="pill warn">
            <i />
            Scheduled · {new Date(movie.publishAt).toLocaleString("en-GB", { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" })}
          </span>
        </p>
      ) : null}
      {error ? <Notice tone="err" title={error} /> : null}
    </>
  );
}

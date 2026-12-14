"use client";

import { useParams } from "next/navigation";
import { MovieEditor } from "@/components/movies/movie-editor";

/** Kept for existing links: the same editor, with focus on the Video section. */
export default function AdminUploadPage() {
  const { id } = useParams<{ id: string }>();
  return <MovieEditor movieId={id} focusUpload />;
}

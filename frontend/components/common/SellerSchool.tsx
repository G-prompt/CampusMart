"use client";
import { useEffect, useState } from "react";
import { useAuth } from "./AuthContext";
const api = process.env.NEXT_PUBLIC_API_URL || "http://localhost:5000";

export default function SellerSchool() {
  const { user, refreshSession } = useAuth();
  const [schools, setSchools] = useState<
    { id: string; name: string; shortName: string }[]
  >([]);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [id, setId] = useState(user?.universityId || "");
  const [matric, setMatric] = useState("");
  useEffect(() => {
    fetch(api + "/api/universities")
      .then((r) => r.json())
      .then((data) => {
        if (!data.success) throw Error();
        setSchools(
          data.universities.filter(
            (s: { sellerApplicationsOpen: boolean }) =>
              s.sellerApplicationsOpen,
          ),
        );
      })
      .catch(() => setError("Unable to load campuses. Refresh to retry."));
  }, []);
  return (
    <form
      className="mt-5 space-y-3 text-sm"
      onSubmit={async (e) => {
        e.preventDefault();
        if (busy) return;
        setBusy(true);
        setError("");
        try {
          const r = await fetch(api + "/api/auth/student-details", {
            method: "PATCH",
            headers: {
              "Content-Type": "application/json",
              Authorization:
                "Bearer " + localStorage.getItem("campusmart-token"),
            },
            body: JSON.stringify({
              universityId: id,
              matricNumber: matric.trim(),
            }),
          });
          const data = await r.json();
          if (!r.ok || !data.success)
            throw Error(data.message || "Check your details.");
          const result = await refreshSession();
          if (!result.success)
            throw Error(result.message || "Refresh to continue.");
        } catch (err) {
          setError(err instanceof Error ? err.message : "Please try again.");
        } finally {
          setBusy(false);
        }
      }}
    >
      <p>
        Confirm your school for seller verification. Only campuses open to new
        sellers appear here.
      </p>
      <label className="block font-bold">
        University
        <select
          required
          value={schools.some((s) => s.id === id) ? id : ""}
          onChange={(e) => {
            setId(e.target.value);
            setMatric("");
          }}
          className="mt-1 w-full rounded-xl border bg-white p-3 text-slate-900"
        >
          <option value="">Choose your school</option>
          {schools.map((s) => (
            <option key={s.id} value={s.id}>
              {s.name} ({s.shortName})
            </option>
          ))}
        </select>
      </label>
      <label className="block font-bold">
        Matric number
        <input
          required
          autoComplete="off"
          value={matric}
          onChange={(e) => setMatric(e.target.value)}
          className="mt-1 w-full rounded-xl border bg-white p-3 text-slate-900"
        />
      </label>
      {error && (
        <p role="alert" className="text-red-600">
          {error}
        </p>
      )}
      <button
        disabled={busy}
        className="w-full rounded-xl bg-accent-400 p-3 font-bold text-black"
      >
        {busy ? "Saving…" : "Save and continue"}
      </button>
    </form>
  );
}

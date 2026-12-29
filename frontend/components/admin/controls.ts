export const btn =
  "rounded-lg border border-slate-200 px-4 py-2 text-sm font-bold hover:bg-amber-50 disabled:opacity-50";
export const primary =
  "rounded-lg bg-slate-950 px-4 py-2 text-sm font-bold text-white disabled:opacity-50";
export const field = "min-w-0 rounded-lg border bg-white px-3 py-2 text-sm";
export async function adminApi(path: string, body?: FormData | string) {
  const r = await fetch(
    (process.env.NEXT_PUBLIC_API_URL || "http://localhost:5000") +
      "/api/admin/" +
      path,
    {
      method: body ? "POST" : "GET",
      cache: "no-store",
      headers: {
        Authorization:
          "Bearer " + sessionStorage.getItem("campusmart-admin-token"),
        ...(typeof body === "string"
          ? { "Content-Type": "application/json" }
          : {}),
      },
      body,
    },
  );
  const d = await r.json().catch(() => null);
  if (!r.ok || !d?.success)
    throw Error(
      d?.message ||
        (r.status === 404
          ? "Admin API missing. Check the backend deployment and API URL."
          : r.status === 401
            ? "Sign in to Admin again."
            : r.status === 403
              ? "Your account does not have this permission."
              : r.status >= 500
                ? "Server error. Check backend logs and pending database migrations."
                : "Unexpected response from the admin API.") +
          " (" +
          r.status +
          " · " +
          path +
          ")",
    );
  return d;
}

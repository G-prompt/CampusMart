// Landmark suggestions only. Sellers decide where they actually offer pickup.
const places: Record<string, string[]> = {
  UNIPORT: [
    "New Convocation Arena, Abuja Campus",
    "University Library, University Park",
  ],
  RSU: [
    "Alumni office, 3 Convocation Arena Road",
    "Convocation Arena entrance, Nkpolu",
  ],
  IAUE: ["University Auditorium, Rumuolumeni Campus"],
  PAMO: ["University Library entrance"],
  UNIUYO: ["TETFund Auditorium, Main Campus, Nwaniba Road"],
};
export function campusSpots(code?: string | null, campus?: string | null) {
  const key = (code || campus || "").toUpperCase().trim();
  return [
    ...new Set([
      ...(places[key === "PUMS" ? "PAMO" : key] || []),
      "Main gate, pedestrian entrance",
      "Main library entrance",
    ]),
  ];
}

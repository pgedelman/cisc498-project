/**
 * Official portraits of members of Congress, by Bioguide ID. The images are
 * US government works (public domain), served from the unitedstates/images
 * project. A member without a valid ID, or whose picture is missing, shows
 * initials instead.
 */
const BIOGUIDE = /^[A-Z]\d{6}$/;
const BASE = "https://unitedstates.github.io/images/congress/225x275";

export function memberPhotoUrl(bioguideId: string | null | undefined): string | null {
  const id = (bioguideId ?? "").trim().toUpperCase();
  return BIOGUIDE.test(id) ? `${BASE}/${id}.jpg` : null;
}

/** Two letters to stand in for a portrait: first and last initial. */
export function memberInitials(member: { first_name?: string | null; last_name?: string | null; full_name?: string | null }): string {
  const first = (member.first_name ?? "").trim();
  const last = (member.last_name ?? "").trim();
  if (first && last) return (first[0] + last[0]).toUpperCase();
  const words = (member.full_name ?? "").trim().split(/\s+/).filter(Boolean);
  if (words.length === 0) return "?";
  return (words[0][0] + (words.length > 1 ? words[words.length - 1][0] : "")).toUpperCase();
}

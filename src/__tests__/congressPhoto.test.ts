import { memberInitials, memberPhotoUrl } from "../lib/congressPhoto";

describe("member portraits", () => {
  it("builds the portrait address from a Bioguide ID", () => {
    expect(memberPhotoUrl("P000197")).toBe("https://unitedstates.github.io/images/congress/225x275/P000197.jpg");
    expect(memberPhotoUrl(" p000197 ")).toBe("https://unitedstates.github.io/images/congress/225x275/P000197.jpg");
  });

  it("gives nothing for a missing or malformed ID", () => {
    expect(memberPhotoUrl(null)).toBeNull();
    expect(memberPhotoUrl("")).toBeNull();
    expect(memberPhotoUrl("../x")).toBeNull();
    expect(memberPhotoUrl("P00019")).toBeNull();
  });

  it("falls back to initials", () => {
    expect(memberInitials({ first_name: "Nancy", last_name: "Pelosi" })).toBe("NP");
    expect(memberInitials({ full_name: "David J. Taylor" })).toBe("DT");
    expect(memberInitials({ full_name: "" })).toBe("?");
  });
});

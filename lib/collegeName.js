/** Which college a registrations row shows (admin, exports, backup): linked, else typed, else the old text. */

/** Add this to a registrations select(): the linked college comes back as row.college. */
export const COLLEGE_JOIN = "college_id, college_other, college:colleges(name, district)";

export const collegeOf = (r) => r?.college?.name || r?.college_other || r?.college_name || "";

/** The same with the district of a linked college (7 names are shared by two colleges). */
export const collegeWithDistrict = (r) => (r?.college?.name && r.college.district ? `${r.college.name} (${r.college.district})` : collegeOf(r));

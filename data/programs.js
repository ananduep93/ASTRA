/**
 * The ASTRA 2027 programs (count = programs.length; nothing else hard-codes it).
 *
 * Names are confirmed. Other details are the 2026 values (see below) or "TBA".
 * Never fill these in with guesses.
 */

export const TBA = "TBA";

/** The film-character poster cards (2026-12-16). Off since the 2026-12-21 redesign: no Marvel theme. */
const SHOW_POSTERS = false;

export const SQUADS = ["Arts", "Tech", "Gaming", "Business", "Fun", "Social Work"];

/*
 * Details below come from the ASTRA 2026 registration forms and the old site (astrafest.live).
 * The coordinator approved reusing them for 2027; the team may still change them.
 * The event day (February 5) and venue (Don Bosco College, Mampetta) are set for every mission. Anything else the forms did not say is TBA.
 * Prizes are the 2027 amounts the organisers gave (2026-12-08; Photography, Corporate Walk and
 * Scavenger Hunt fees + prizes confirmed from their posters the same day); every other program shows
 * "Prizes announced soon" until its prizes are confirmed.
 * The admin panel (database) wins over these values whenever it has its own.
 */
export const EVENT_DATE = "February 5";
export const EVENT_VENUE = "Don Bosco College, Mampetta";
const venueText = (room) => (room && room !== "College premises" ? `${EVENT_VENUE} (${room})` : EVENT_VENUE);
const program = (id, name, squad, d = {}) => ({
  id,
  name,
  squad,
  // Event day (confirmed by the organisers): February 5 for every mission.
  date: EVENT_DATE,
  time: d.time ?? TBA,
  // Event venue (confirmed): the college. A room is added in brackets where the form named one.
  venue: venueText(d.venue),
  contact: d.contact ?? TBA,
  team: d.team ?? TBA,
  fee: d.fee ?? TBA,
  // Prizes: "TBA" = not announced yet ("Prizes announced soon"); prizeSecond null = there is no 2nd prize.
  prizeFirst: d.prizeFirst ?? TBA,
  prizeSecond: d.prizeSecond === null ? null : (d.prizeSecond ?? TBA),
  hostedBy: d.hostedBy ?? null,
  subtitle: d.subtitle ?? null,
  rules: d.rules ? d.rules.map((r, i) => `${i + 1}. ${r}`).join("\n") : TBA,
  // The program's photo; null where none exists yet (noImage), so nothing asks for a missing file.
  image: d.noImage ? null : `/programs/${id}.webp`,
  // A finished poster (3:4) from the organisers: shown instead of the dot shape where it exists.
  // 2026-12-21 redesign: the character posters are off everywhere (SHOW_POSTERS); the dot art shows.
  poster: SHOW_POSTERS && d.poster ? `/programs/posters/${id}.webp` : null,
  // The character card (Anandu's cut-outs, "program images/char cards" -> scripts/make-posters.py):
  // the picture on the new site's program cards (2026-12-21). null = no card yet: the cards show
  // their category shapes instead.
  card: d.poster ? `/programs/posters/${id}.webp` : null,
  // Optional web motif drawn over the poster (components/Programs/MotifWeb.jsx). null = none.
  motif: d.motif ?? null,
});

export const programs = [
  program("photography", "Photography", "Arts", {
    time: "11:00 AM", venue: "College premises", contact: "73061 15610", team: "Individual",
    fee: "₹1", prizeFirst: "₹2,000", prizeSecond: "₹1,000", poster: true, // web motif off (2026-12-16): it drew a box around the cut-out
    rules: [
      "Open to all registered students.",
      "Only one photograph per participant.",
      "The photograph must be original and taken by the participant.",
      "The photo must follow the given theme.",
      "Basic editing (brightness, contrast, cropping) is allowed; heavy manipulation is not.",
    ],
  }),
  program("face-painting", "Face Painting", "Arts", {
    time: "11:30 AM", venue: "College premises", contact: "88484 49718", team: "Team", poster: true,
    fee: "₹1", prizeFirst: "₹2,000", prizeSecond: "₹1,000",
    rules: [
      "Face painting must follow the given theme.",
      "Teams must bring their own props and equipment.",
      "Participants must arrive on time.",
      "The judges' decision is final.",
    ],
  }),
  program("theme-dance", "Theme Dance", "Arts", {
    time: "10:00 AM", venue: "Bosco Auditorium", contact: "79072 88406", team: "5 to 8 members", poster: true,
    fee: "₹1",
    rules: [
      "Theme: Dreams of Youth. It is a group event of 5 to 8 members.",
      "Time limit: 8 to 10 minutes.",
      "Teams choose their own songs, bring them on a pen drive and give them to the event coordinator before the event.",
      "Judged on rhythm, formation, synchronisation, expressions, costumes, makeup, setup and overall effect.",
      "Teams must report 30 minutes before their performance.",
    ],
  }),
  program("fashion-show-group", "Fashion Show Group", "Arts", {
    time: "4:00 PM", venue: "Bosco Auditorium", contact: "88487 79684", team: "4 to 6 members", hostedBy: "Department of Social Work", poster: true,
    fee: "₹1", prizeFirst: "₹5,000", prizeSecond: "₹3,000",
    rules: [
      "Minimum 4 and maximum 6 participants per team.",
      "Time limit: 15 minutes per team.",
      "Costumes and presentation must reflect the theme Tradition to Trend.",
      "Judged on ramp walk, confidence, creativity, coordination and theme presentation.",
    ],
  }),
  program("fashion-show-single", "Fashion Show Single", "Arts", {
    time: "3:00 PM", venue: "Bosco Auditorium", contact: "88487 79684", team: "Individual", poster: true,
    fee: "₹1",
    rules: [
      "This is an individual event.",
      "Time limit: 5 minutes per participant.",
      "Costume and walk must reflect the theme Tradition to Trend.",
      "Judged on ramp walk, confidence, expressions, creativity and theme presentation.",
    ],
  }),
  program("reel-making", "Reel Making", "Arts", {
    time: "11:00 AM", venue: "College premises", contact: "88485 31810", team: "Up to 2 members", poster: true,
    fee: "₹1",
    rules: [
      "Open to all registered students.",
      "Individual or a group of up to 2 members.",
      "The reel must be 30 to 60 seconds long.",
      "Content must be original and relevant to the given theme.",
      "Obscene, offensive or inappropriate content is not allowed.",
      "Video format: MP4 (full details TBA).",
    ],
  }),
  program("rj-hunt", "RJ Hunt", "Fun", {
    time: "10:00 AM", venue: "BCom 1st year classroom", contact: "85471 72892", team: "Individual", poster: true,
    fee: "₹1",
    rules: [
      "Open to all registered participants.",
      "Individual participation only.",
      "No spot registration unless announced.",
      "Language as set by the judges (Malayalam / English).",
      "Each participant gets a fixed time; going over may mean lost points or disqualification.",
      "No outside help during the performance.",
      "The judges' decision is final and binding.",
    ],
  }),
  program("logo-design", "Logo Design", "Tech", {
    time: "11:30 AM", venue: "Computer Lab", contact: "90486 74526", team: "Individual", poster: true,
    fee: "₹1",
    rules: [
      "Open to all registered students.",
      "Individual participation only.",
      "The logo must be original and must not break any copyright.",
      "Designs must fit the theme of the fest.",
    ],
  }),
  program("coding-competition", "Coding Competition", "Tech", {
    time: "11:30 AM", venue: "Computer Lab", contact: "88917 85680", team: "Individual", poster: true,
    fee: "₹1",
    rules: [
      "Open to all registered students.",
      "Individual participation.",
      "Programming language: C.",
      "No internet access during the competition.",
      "Solve the given problems within the time allowed.",
      "Malpractice or copying means disqualification.",
      "Mobile phones and external storage devices are not allowed.",
    ],
  }),
  program("e-sports", "E-Sports (BGMI, E-Football)", "Gaming", {
    time: "BGMI 10:00 AM · E-Football 2:00 PM", venue: "Savio Hall", contact: "79071 91089", team: "Team or solo", poster: true,
    fee: "₹1",
    rules: [
      "Any cheating (hacking, scripts, exploiting game bugs, GFX tools, cracked versions) is strictly prohibited.",
      "Laptops are not allowed for gaming.",
      "Games: BGMI and E-Football.",
    ],
  }),
  program("mini-militia", "Mini Militia", "Gaming", {
    time: "11:30 AM", venue: "BCA 1st year classroom", contact: "85940 40535", team: "Individual", poster: true,
    fee: "₹1",
    rules: [
      "Played on Mini Militia Classic only.",
      "Install the game before the match.",
      "Matches are in Classic Mode only.",
      "Up to 12 players at a time; with more players the tournament runs in rounds.",
      "Matches last 15 minutes; the organisers choose the maps.",
      "Unlimited ammo or health, pro packs, mods, hacks and third-party apps are prohibited.",
      "External controllers, emulators and unfair play are not allowed.",
    ],
  }),
  program("best-manager", "Best Manager", "Business", {
    time: "10:30 AM", venue: "Rua Hall", contact: "97476 04750", team: "Individual", hostedBy: "Department of Commerce", poster: true,
    fee: "₹1", prizeFirst: "₹2,000", prizeSecond: null, // 1st prize only
    rules: [
      "Individual participation.",
      "Bring your own laptop, pen drive and the software you need for your presentation.",
      "Be on time.",
      "15 minutes per participant.",
      "The judges' decision is final.",
    ],
  }),
  program("business-quiz", "Business Quiz", "Business", {
    time: "2:00 PM", venue: "Rua Hall", contact: "75929 18250", team: "2 members, same college", hostedBy: "Department of Commerce", poster: true,
    fee: "₹1", prizeFirst: "₹2,000", prizeSecond: "₹1,000",
    rules: [
      "Each team has two members from the same college.",
      "Carry a valid college ID card for verification.",
      "No electronic gadgets.",
      "Report to the venue 30 minutes before the event.",
      "The quiz runs in several rounds.",
      "The quizmaster's and organisers' decision is final.",
    ],
  }),
  program("corporate-walk", "Corporate Walk", "Business", {
    time: "2:00 PM", venue: "Bosco Auditorium", contact: "79024 97520", team: "5 to 10 members",
    fee: "₹1", prizeFirst: "₹5,000", prizeSecond: "₹2,000", poster: true,
    rules: [
      "Minimum 5 participants per team.",
      "Maximum 10 participants per team.",
      "Teams must bring their own props and equipment.",
      "The judges' decision is final.",
    ],
  }),
  program("scavenger-hunt", "Scavenger Hunt", "Fun", {
    fee: "₹1", prizeFirst: "₹7,000", prizeSecond: "₹5,000", poster: true,
  }),
  // Added 2026-12-08 (ASTRA 2027 only). Fee, team size, rules, date and venue: TBA.
  program("reverse-marketing", "Reverse Marketing", "Business", {
    noImage: true, // no photo or card yet
    prizeFirst: "₹2,000", prizeSecond: "₹1,000",
  }),
  program("shark-tank", "Shark Tank", "Business", {
    noImage: true, // no photo or card yet
    subtitle: "Business Idea Presentation",
    prizeFirst: "₹2,000", prizeSecond: "₹1,000",
  }),
  program("best-social-worker", "Best Social Worker", "Social Work", {
    noImage: true, // no photo or card yet
    hostedBy: "Department of Social Work",
    prizeFirst: "₹2,000", prizeSecond: null, // 1st prize only
  }),
  // Not the same program as Reverse Marketing (different department).
  program("marketing-game", "Marketing Game", "Business", {
    noImage: true, // no photo or card yet
    hostedBy: "Department of Commerce",
    prizeFirst: "₹2,000", prizeSecond: null, // 1st prize only
  }),
];

export const programsBySquad = (squad) => programs.filter((p) => p.squad === squad);

export default programs;

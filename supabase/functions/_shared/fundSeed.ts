/**
 * The investment firms whose 13F holdings the app may follow: candidates for
 * the selection rule (`selectFunds` in form13f.ts) and two named exceptions.
 * Being on this list does not make a fund followed: each quarter the rule
 * keeps the largest 25 that pass (fewer than 150 positions, at least half the
 * value in the top ten, most of last quarter's positions kept).
 *
 * Every CIK was checked against the SEC's submissions API (the name EDGAR
 * holds for it is in the comment). `manager` is set only where it is beyond
 * doubt who runs the money today. `logoUrl` is the firm's own site icon,
 * fetched and looked at on 15 Nov 2026; null where the site has none worth
 * showing (the app then draws the firm's initials).
 */

import type { FundSeed } from "./form13f.ts";

export const FUND_SEED: FundSeed[] = [
  {
    cik: "0001067983", // BERKSHIRE HATHAWAY INC
    slug: "berkshire-hathaway",
    name: "Berkshire Hathaway",
    manager: "Warren Buffett · Greg Abel",
    descriptor: "Omaha holding company whose stock portfolio is the most followed 13F there is.",
    website: "https://www.berkshirehathaway.com",
    logoUrl: "https://static2.finnhub.io/file/publicdatany/finnhubimage/stock_logo/BRK.B.png",
  },
  {
    cik: "0002026053", // PERSHING SQUARE INC.
    slug: "pershing-square",
    name: "Pershing Square",
    manager: "Bill Ackman",
    descriptor: "New York activist investor that holds about a dozen large companies at a time.",
    website: "https://pershingsquareholdings.com",
    logoUrl: null,
    // Pershing Square Capital Management, L.P.: filed the firm's 13F until mid-2025 and now files a notice pointing here.
    earlierCiks: ["0001336528"],
  },
  {
    cik: "0001647251", // TCI Fund Management Ltd
    slug: "tci",
    name: "TCI Fund Management",
    manager: "Chris Hohn",
    descriptor: "London activist fund that owns a short list of large companies for years.",
    website: "https://www.tcifund.com",
    logoUrl: "https://www.tcifund.com/Images/favicon/favicon-32x32.png",
  },
  {
    cik: "0001167483", // TIGER GLOBAL MANAGEMENT LLC
    slug: "tiger-global",
    name: "Tiger Global Management",
    manager: "Chase Coleman",
    descriptor: "New York investor in internet and software companies, public and private.",
    website: "https://www.tigerglobal.com",
    logoUrl: "https://www.tigerglobal.com/Templates/TigerGlobal/media/favicon_160x160.png",
  },
  {
    cik: "0001135730", // COATUE MANAGEMENT LLC
    slug: "coatue",
    name: "Coatue Management",
    manager: "Philippe Laffont",
    descriptor: "New York technology investor.",
    website: "https://www.coatue.com",
    logoUrl: "https://www.coatue.com/favicon.jpg",
  },
  {
    cik: "0001061165", // LONE PINE CAPITAL LLC
    slug: "lone-pine",
    name: "Lone Pine Capital",
    manager: null,
    descriptor: "Greenwich stock-picking fund founded by Stephen Mandel.",
    website: "https://www.lonepinecapital.com",
    logoUrl: "https://www.lonepinecapital.com/wp-content/uploads/cropped-favicon-180x180.png",
  },
  {
    cik: "0001103804", // VIKING GLOBAL INVESTORS LP
    slug: "viking-global",
    name: "Viking Global Investors",
    manager: "Andreas Halvorsen",
    descriptor: "Stamford stock-picking fund.",
    website: "https://www.vikingglobal.com",
    logoUrl: "https://vikingglobal.com/wp-content/uploads/2025/06/cropped-viking-fav-180x180.png",
  },
  {
    cik: "0001656456", // Appaloosa LP
    slug: "appaloosa",
    name: "Appaloosa",
    manager: "David Tepper",
    descriptor: "David Tepper's fund, run as a family office since 2019.",
    website: "https://www.amlp.com",
    logoUrl: "https://www.amlp.com/favicon.ico",
  },
  {
    cik: "0001536411", // Duquesne Family Office LLC
    slug: "duquesne",
    name: "Duquesne Family Office",
    manager: "Stanley Druckenmiller",
    descriptor: "Stanley Druckenmiller's family office.",
    website: null,
    logoUrl: null,
  },
  {
    cik: "0001061768", // BAUPOST GROUP LLC/MA
    slug: "baupost",
    name: "Baupost Group",
    manager: "Seth Klarman",
    descriptor: "Boston value investor.",
    website: "https://www.baupost.com",
    logoUrl: null,
  },
  {
    cik: "0001040273", // Third Point LLC
    slug: "third-point",
    name: "Third Point",
    manager: "Daniel Loeb",
    descriptor: "New York event-driven and activist fund.",
    website: "https://www.thirdpoint.com",
    logoUrl: "https://www.thirdpoint.com/favicon.ico",
  },
  {
    cik: "0000921669", // ICAHN CARL C
    slug: "icahn",
    name: "Icahn",
    manager: "Carl Icahn",
    descriptor: "Carl Icahn's holdings, mostly through Icahn Enterprises.",
    website: "https://www.ielp.com",
    logoUrl: null,
  },
  {
    cik: "0001791786", // Elliott Investment Management L.P.
    slug: "elliott",
    name: "Elliott Investment Management",
    manager: "Paul Singer",
    descriptor: "Activist fund. Its 13F also lists large option positions.",
    website: "https://www.elliottmgmt.com",
    logoUrl: "https://www.elliottmgmt.com/wp-content/uploads/2023/08/cropped-favicon-32x32-1.jpeg",
  },
  {
    cik: "0001345471", // TRIAN FUND MANAGEMENT, L.P.
    slug: "trian",
    name: "Trian Fund Management",
    manager: "Nelson Peltz",
    descriptor: "Activist fund that takes large stakes in a few companies.",
    website: "https://www.trianpartners.com",
    logoUrl: "https://trianpartners.com/favicon.ico",
  },
  {
    cik: "0001489933", // DME Capital Management, LP
    slug: "greenlight",
    name: "Greenlight Capital",
    manager: "David Einhorn",
    descriptor: "New York value fund. Files as DME Capital Management.",
    website: "https://www.greenlightcapital.com",
    logoUrl: null,
  },
  {
    cik: "0001029160", // SOROS FUND MANAGEMENT LLC
    slug: "soros",
    name: "Soros Fund Management",
    manager: null,
    descriptor: "The Soros family's investment office.",
    website: "https://www.sorosfundmgmt.com",
    logoUrl: "https://sorosfundmgmt.com/wp-content/uploads/2025/04/Favicon_512x512px-1-300x300.png",
  },
  {
    cik: "0001709323", // Himalaya Capital Management LLC
    slug: "himalaya",
    name: "Himalaya Capital",
    manager: "Li Lu",
    descriptor: "Seattle value fund with a handful of positions.",
    website: "https://www.himcap.com",
    logoUrl: "https://cdn.prod.website-files.com/5ef3c7300432b4eb48659917/5f2c59804e68197abbe86cca_Himalaya%20Logo%20Only%20(32x32).png",
  },
  {
    cik: "0001517137", // Starboard Value LP
    slug: "starboard",
    name: "Starboard Value",
    manager: "Jeff Smith",
    descriptor: "New York activist fund.",
    website: "https://www.starboardvalue.com",
    logoUrl: "https://www.starboardvalue.com/wp-content/uploads/favicon-180x180.png",
  },
  {
    cik: "0001418814", // ValueAct Holdings, L.P.
    slug: "valueact",
    name: "ValueAct Capital",
    manager: "Mason Morfit",
    descriptor: "San Francisco activist fund that often takes board seats.",
    website: "https://www.valueact.com",
    logoUrl: "https://valueact.com/apple-touch-icon.png",
  },
  {
    cik: "0001166559", // GATES FOUNDATION TRUST
    slug: "gates-foundation",
    name: "Gates Foundation Trust",
    manager: null,
    descriptor: "The endowment of the Gates Foundation.",
    website: "https://www.gatesfoundation.org",
    logoUrl: "https://www.gatesfoundation.org/wp-content/uploads/2026/10/cropped-GF-Monogram-Weathered-Slate-on-Saffron_Site-Icon-Crop.png?w=180",
  },
  {
    cik: "0001112520", // AKRE CAPITAL MANAGEMENT LLC
    slug: "akre",
    name: "Akre Capital Management",
    manager: null,
    descriptor: "Virginia fund that holds a small number of companies for the long run.",
    website: "https://www.akrecapital.com",
    logoUrl: "https://www.akrecapital.com/favicon.ico",
  },
  {
    cik: "0001569205", // Fundsmith LLP
    slug: "fundsmith",
    name: "Fundsmith",
    manager: "Terry Smith",
    descriptor: "London manager of a concentrated global fund.",
    website: "https://www.fundsmith.co.uk",
    logoUrl: "https://www.fundsmith.co.uk/apple-touch-icon.png",
  },
  {
    cik: "0001541617", // Altimeter Capital Management, LP
    slug: "altimeter",
    name: "Altimeter Capital",
    manager: "Brad Gerstner",
    descriptor: "Technology investor, public and private.",
    website: "https://www.altimeter.com",
    logoUrl: "https://www.altimeter.com/media/apple-touch-icon.png",
  },
  {
    cik: "0001747057", // D1 Capital Partners L.P.
    slug: "d1",
    name: "D1 Capital Partners",
    manager: "Dan Sundheim",
    descriptor: "New York investor in public and private companies.",
    website: null,
    logoUrl: null,
  },
  {
    cik: "0001387322", // Whale Rock Capital Management LLC
    slug: "whale-rock",
    name: "Whale Rock Capital",
    manager: "Alex Sacerdote",
    descriptor: "Boston technology fund.",
    website: "https://www.whalerockcapital.com",
    logoUrl: null,
  },
  {
    cik: "0001602189", // Dragoneer Investment Group, LLC
    slug: "dragoneer",
    name: "Dragoneer Investment Group",
    manager: "Marc Stad",
    descriptor: "San Francisco growth investor.",
    website: "https://www.dragoneer.com",
    logoUrl: "https://cdn.prod.website-files.com/67d468571abba14b3eeb3ed0/68406326cfe9e67ec35b192b_fav_icon_256.png",
  },
  {
    cik: "0001358706", // ABRAMS CAPITAL MANAGEMENT, L.P.
    slug: "abrams",
    name: "Abrams Capital",
    manager: "David Abrams",
    descriptor: "Boston value fund with few positions.",
    website: "https://www.abramscapital.com",
    logoUrl: "https://www.abramscapital.com/Templates/Abrams/media/apple-touch-icon.png",
  },
  {
    cik: "0001762304", // HHLR ADVISORS, LTD.
    slug: "hhlr",
    name: "HHLR Advisors",
    manager: "Zhang Lei",
    descriptor: "The US-listed stock arm of Hillhouse.",
    website: "https://www.hillhouseinvestment.com",
    logoUrl: "https://www.hillhouseinvestment.com/wp-content/uploads/2025/05/cropped-Hillhouse_Symbol_Full_RGB@4x-180x180.png",
  },
  {
    cik: "0000934639", // MAVERICK CAPITAL LTD
    slug: "maverick",
    name: "Maverick Capital",
    manager: "Lee Ainslie",
    descriptor: "Dallas stock-picking fund.",
    website: "https://www.maverickcap.com",
    logoUrl: "https://maverickcapital.com/apple-touch-icon.png",
  },
  {
    cik: "0001138995", // GLENVIEW CAPITAL MANAGEMENT, LLC
    slug: "glenview",
    name: "Glenview Capital",
    manager: "Larry Robbins",
    descriptor: "New York fund with a focus on health care.",
    website: null,
    logoUrl: null,
  },
  {
    cik: "0001035674", // PAULSON & CO. INC.
    slug: "paulson",
    name: "Paulson & Co.",
    manager: "John Paulson",
    descriptor: "John Paulson's family office.",
    website: "https://www.paulsonco.com",
    logoUrl: "https://img1.wsimg.com/isteam/ip/96e5ec5b-0258-4be5-82f1-dd0bdf9cb6d2/blob-31fc235.png/:/rs=w:180,h:180,m",
  },
  {
    cik: "0001581811", // Egerton Capital (UK) LLP
    slug: "egerton",
    name: "Egerton Capital",
    manager: "John Armitage",
    descriptor: "London stock-picking fund.",
    website: "https://www.egertoncapital.com",
    logoUrl: "https://dyxactu5d6zp3.cloudfront.net/app/uploads/2024/03/cropped-egerton-favicon-180x180.png",
  },
  {
    cik: "0001720792", // Ruane, Cunniff & Goldfarb L.P.
    slug: "ruane-cunniff",
    name: "Ruane, Cunniff & Goldfarb",
    manager: null,
    descriptor: "Manager of the Sequoia Fund.",
    website: "https://www.ruanecunniff.com",
    logoUrl: "https://www.ruanecunniff.com/wp-content/uploads/2023/11/ruane-favicon-300x300.png",
  },
  {
    cik: "0001096343", // MARKEL GROUP INC.
    slug: "markel",
    name: "Markel Group",
    manager: "Tom Gayner",
    descriptor: "Insurer whose stock portfolio is run in Berkshire's manner.",
    website: "https://www.markel.com",
    logoUrl: "https://mkl-sitecore102-prod-326360-cdn-endpoint.azureedge.net/-/media/markel-shared/logos/favicon/markel-favicon.png?rev=94b79220a4e84f9eb80473d2eeaa73ff",
  },
  {
    cik: "0001503174", // SRS Investment Management, LLC
    slug: "srs",
    name: "SRS Investment Management",
    manager: "Karthik Sarma",
    descriptor: "New York fund with a few very large positions.",
    website: null,
    logoUrl: null,
  },
  {
    cik: "0001410830", // Matrix Capital Management Company, LP
    slug: "matrix",
    name: "Matrix Capital Management",
    manager: "David Goel",
    descriptor: "Technology fund.",
    website: null,
    logoUrl: null,
  },
  {
    cik: "0001279936", // CANTILLON CAPITAL MANAGEMENT LLC
    slug: "cantillon",
    name: "Cantillon Capital Management",
    manager: "William von Mueffling",
    descriptor: "Global stock-picking fund.",
    website: null,
    logoUrl: null,
  },
  {
    cik: "0000860643", // GARDNER RUSSO & QUINN LLC
    slug: "gardner-russo-quinn",
    name: "Gardner Russo & Quinn",
    manager: "Tom Russo",
    descriptor: "Long-term owner of consumer brands.",
    website: null,
    logoUrl: null,
  },
  {
    cik: "0001034524", // POLEN CAPITAL MANAGEMENT LLC
    slug: "polen",
    name: "Polen Capital",
    manager: null,
    descriptor: "Growth-stock manager.",
    website: "https://www.polencapital.com",
    logoUrl: "https://www.polencapital.com/hubfs/_web/Brand%20Images/favicon-polen-capital-pc.png",
  },
  {
    cik: "0001641864", // Giverny Capital Inc.
    slug: "giverny",
    name: "Giverny Capital",
    manager: "François Rochon",
    descriptor: "Montreal long-term investor.",
    website: "https://givernycapital.com",
    logoUrl: null,
  },
  {
    cik: "0001036325", // DAVIS SELECTED ADVISERS
    slug: "davis",
    name: "Davis Selected Advisers",
    manager: "Chris Davis",
    descriptor: "Manager of the Davis funds.",
    website: "https://www.davisadvisors.com",
    logoUrl: "https://davisetfs.com/favicon.ico",
  },
  {
    cik: "0000807985", // SOUTHEASTERN ASSET MANAGEMENT INC/TN/
    slug: "southeastern",
    name: "Southeastern Asset Management",
    manager: "Mason Hawkins",
    descriptor: "Manager of the Longleaf Partners funds.",
    website: "https://www.southeasternasset.com",
    logoUrl: "https://southeasternasset.com/wp-content/uploads/2019/09/cropped-SE_Opengraph-1200x630px-300x300.jpg",
  },
  {
    cik: "0001056831", // FAIRHOLME CAPITAL MANAGEMENT LLC
    slug: "fairholme",
    name: "Fairholme Capital",
    manager: "Bruce Berkowitz",
    descriptor: "Manager of the Fairholme Fund, with very few positions.",
    website: "https://www.fairholmefunds.com",
    logoUrl: "https://www.fairholmefunds.com/favicon.ico",
  },
  {
    cik: "0001998597", // JANA Partners Management, LP
    slug: "jana",
    name: "JANA Partners",
    manager: "Barry Rosenstein",
    descriptor: "New York activist fund.",
    website: "https://www.janapartners.com",
    logoUrl: "https://www.janapartners.com/Templates/Jana/media/favicon-32x32.png",
  },
  {
    cik: "0001535472", // Corvex Management LP
    slug: "corvex",
    name: "Corvex Management",
    manager: "Keith Meister",
    descriptor: "New York activist fund.",
    website: null,
    logoUrl: null,
  },
  {
    cik: "0001582090", // Sachem Head Capital Management LP
    slug: "sachem-head",
    name: "Sachem Head Capital",
    manager: "Scott Ferguson",
    descriptor: "New York activist fund.",
    website: "https://www.sachemhead.com",
    logoUrl: "https://www.sachemhead.com/favicon.ico",
  },
  {
    cik: "0001365341", // Cevian Capital II GP LTD
    slug: "cevian",
    name: "Cevian Capital",
    manager: "Christer Gardell",
    descriptor: "European activist fund. Only its US-listed holdings are in a 13F.",
    website: "https://www.ceviancapital.com",
    logoUrl: "https://cevian.com/wp-content/uploads/2025/02/cropped-cevian-cion-red-180x180.png",
  },
  {
    cik: "0001549575", // Dalal Street, LLC
    slug: "dalal-street",
    name: "Dalal Street",
    manager: "Mohnish Pabrai",
    descriptor: "Mohnish Pabrai's US-listed holdings.",
    website: null,
    logoUrl: null,
  },
  {
    cik: "0000949509", // OAKTREE CAPITAL MANAGEMENT LP
    slug: "oaktree",
    name: "Oaktree Capital Management",
    manager: "Howard Marks",
    descriptor: "Credit investor. Its 13F covers its listed shares only.",
    website: "https://www.oaktreecapital.com",
    logoUrl: "https://www.oaktreecapital.com/Assets/OaktreeCap/Images/favicon_1024x1024_1.png",
  },
  {
    cik: "0001798849", // Durable Capital Partners LP
    slug: "durable",
    name: "Durable Capital Partners",
    manager: "Henry Ellenbogen",
    descriptor: "Growth investor, public and private.",
    website: "https://www.durablecap.com",
    logoUrl: "https://www.durablecap.com/favicon.ico",
  },
  {
    cik: "0001553733", // Brave Warrior Advisors, LLC
    slug: "brave-warrior",
    name: "Brave Warrior Advisors",
    manager: "Glenn Greenberg",
    descriptor: "New York fund with few positions.",
    website: null,
    logoUrl: null,
  },
  {
    cik: "0001113000", // KENSICO CAPITAL MANAGEMENT CORP
    slug: "kensico",
    name: "Kensico Capital Management",
    manager: "Michael Lowenstein",
    descriptor: "Greenwich stock-picking fund.",
    website: null,
    logoUrl: null,
  },
  {
    cik: "0000909661", // FARALLON CAPITAL MANAGEMENT, L.L.C.
    slug: "farallon",
    name: "Farallon Capital Management",
    manager: null,
    descriptor: "San Francisco multi-strategy fund.",
    website: "https://www.faralloncapital.com",
    logoUrl: "https://cdn.prod.website-files.com/66edc75f3ad17588332fa62a/6786ae42ec2b237735d6eaa7_faralloncompass.png",
  },
  {
    cik: "0001697748", // ARK Investment Management LLC
    slug: "ark",
    name: "ARK Investment Management",
    manager: "Cathie Wood",
    descriptor: "Manager of the ARK exchange-traded funds.",
    website: "https://www.ark-funds.com",
    logoUrl: "https://www.ark-funds.com/cropped-ark-funds-favicon-1-192x192.png",
    exception: { note: "Followed by name. ARK runs several funds with hundreds of positions between them and trades daily, so this quarterly list dates quickly." },
  },
  {
    cik: "0001350694", // Bridgewater Associates, LP
    slug: "bridgewater",
    name: "Bridgewater Associates",
    manager: null,
    descriptor: "The largest hedge fund, founded by Ray Dalio.",
    website: "https://www.bridgewater.com",
    logoUrl: "https://www.bridgewater.com/apple-touch-icon.png",
    exception: { note: "Followed by name. Bridgewater's list is broad, several hundred positions, and changes a great deal from one quarter to the next: read it as a snapshot, not a set of convictions." },
  },
];

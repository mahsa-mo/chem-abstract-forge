import { locales } from "./i18n";

export const SITE_NAME = "ChemStudio";
export const DEFAULT_SITE_URL = "https://chemstudio.app";
export const OG_IMAGE_PATH = "/og-image.jpg";

export function getSiteOrigin(): string {
  if (typeof window !== "undefined" && window.location?.origin) {
    return window.location.origin.replace(/\/+$/, "");
  }
  const appUrl = typeof process !== "undefined" ? process.env["APP_URL"]?.trim() : undefined;
  return (appUrl || DEFAULT_SITE_URL).replace(/\/+$/, "");
}

export interface RouteSeoInput {
  title: string;
  description: string;
  path: "/" | "/pricing" | "/auth" | "/admin" | "/polymer";
  ogTitle?: string;
  ogDescription?: string;
  noindex?: boolean;
  includeHreflang?: boolean;
}

export function buildRouteSeo({
  title,
  description,
  path,
  ogTitle,
  ogDescription,
  noindex = false,
  includeHreflang = false,
}: RouteSeoInput) {
  const origin = getSiteOrigin();
  const normalizedPath = path === "/" ? "/" : path.replace(/\/+$/, "");
  const canonicalUrl = `${origin}${normalizedPath}`;
  const imageUrl = `${origin}${OG_IMAGE_PATH}`;
  const resolvedOgTitle = ogTitle ?? title;
  const resolvedOgDesc = ogDescription ?? description;

  const meta: Array<Record<string, string>> = [
    { title },
    { name: "description", content: description },
    { property: "og:type", content: "website" },
    { property: "og:site_name", content: SITE_NAME },
    { property: "og:url", content: canonicalUrl },
    { property: "og:title", content: resolvedOgTitle },
    { property: "og:description", content: resolvedOgDesc },
    { property: "og:image", content: imageUrl },
    { property: "og:image:alt", content: `${SITE_NAME} — Scientific Vector Workbench` },
    { name: "twitter:card", content: "summary_large_image" },
    { name: "twitter:site", content: "@ChemStudio" },
    { name: "twitter:title", content: resolvedOgTitle },
    { name: "twitter:description", content: resolvedOgDesc },
    { name: "twitter:image", content: imageUrl },
  ];

  if (noindex) {
    meta.push({ name: "robots", content: "noindex, nofollow" });
  }

  const links: Array<Record<string, string>> = noindex
    ? []
    : [{ rel: "canonical", href: canonicalUrl }];

  if (!noindex && includeHreflang) {
    for (const loc of locales) {
      links.push({
        rel: "alternate",
        hrefLang: loc.code,
        href: `${canonicalUrl}?lang=${loc.code}`,
      });
    }
    links.push({
      rel: "alternate",
      hrefLang: "x-default",
      href: canonicalUrl,
    });
  }

  return { meta, links };
}

export function buildHomeJsonLd(origin = getSiteOrigin()) {
  const siteUrl = `${origin}/`;
  return [
    {
      type: "application/ld+json",
      children: JSON.stringify({
        "@context": "https://schema.org",
        "@type": "WebApplication",
        name: SITE_NAME,
        url: siteUrl,
        image: `${origin}${OG_IMAGE_PATH}`,
        applicationCategory: "EducationalApplication",
        operatingSystem: "All",
        description:
          "Publication-grade scientific vector graphics workbench for chemistry papers, reaction schemes, SMILES 2D drawing, 3D molecule viewing, and ACS/Elsevier submission dossiers.",
        offers: {
          "@type": "AggregateOffer",
          priceCurrency: "USD",
          lowPrice: "0",
          highPrice: "49",
          offerCount: "3",
        },
        creator: {
          "@type": "Organization",
          name: "ChemStudio Labs",
          url: siteUrl,
        },
      }),
    },
    {
      type: "application/ld+json",
      children: JSON.stringify({
        "@context": "https://schema.org",
        "@type": "FAQPage",
        mainEntity: [
          {
            "@type": "Question",
            name: "Are ChemStudio vector graphics compliant with ACS & Elsevier policies?",
            acceptedAnswer: {
              "@type": "Answer",
              text: "Yes, 100%. All graphics and reaction schemes in ChemStudio are generated as deterministic vector SVG/EPS files with 300 DPI resolution, fully compliant with ACS, Elsevier, Nature, Cell, and Wiley guidelines.",
            },
          },
          {
            "@type": "Question",
            name: "How do I convert SMILES and chemical formulas into 2D structures?",
            acceptedAnswer: {
              "@type": "Answer",
              text: "In the 2D Structure Drawer, simply paste your SMILES string or chemical formula to parse a clean 2D vector structure with CPK color schemes, fully editable and downloadable as SVG.",
            },
          },
          {
            "@type": "Question",
            name: "Is ChemStudio a web-based alternative to ChemDraw and BioRender?",
            acceptedAnswer: {
              "@type": "Answer",
              text: "Yes. ChemStudio unifies 2D ChemDraw-style drawing, BioRender-grade vector formatting, PubChem 3D molecular visualization, and stoichiometry reaction balancing into one web-based platform.",
            },
          },
          {
            "@type": "Question",
            name: "How does reaction balancing and atom economy work in the Stoichiometry Lab?",
            acceptedAnswer: {
              "@type": "Answer",
              text: "Enter your chemical reaction equation; the lab automatically calculates stoichiometric balancing coefficients, precise molar masses, reaction yield percentage, atom economy, and environmental E-factor.",
            },
          },
        ],
      }),
    },
  ];
}

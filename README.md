# @mcoster/astro-local-package

Reusable Astro components and utilities for local service provider websites.

## Features

- Pre-built Astro components (heroes, service grids, forms, footer, SEO)
- Location pages and footer suburb selection from static JSON or PostGIS
- Configurable business profile via `config/business.yaml` and `PUBLIC_*` env vars
- Tailwind CSS v4 compatible scoped styles
- Strict single-graph JSON-LD schema and FAQ collection
- Cost content validation with required governance metadata

## Installation

```bash
npm install github:mcoster/astro-local-package#main
```

Or pin a version/branch in `package.json`:

```json
{
  "dependencies": {
    "@mcoster/astro-local-package": "github:mcoster/astro-local-package#main"
  }
}
```

## Quick Start

```bash
git clone https://github.com/mcoster/astro-local-client-template my-client-site
cd my-client-site
npm install
cp config/business.example.yaml config/business.yaml
npm run dev
```

Typical project layout:

```text
my-client-site/
├── config/business.yaml       # Business configuration
├── src/pages/                 # Site pages
├── src/content/               # Services/cost content
├── src/data/suburbs.json      # Optional static suburb data
└── public/                    # Static assets
```

## Using Components

```astro
---
import Layout from '@mcoster/astro-local-package/layouts/Layout.astro';
import Hero from '@mcoster/astro-local-package/components/Hero.astro';
import ServicesGrid from '@mcoster/astro-local-package/components/ServicesGrid.astro';
---
<Layout title="Home">
  <Hero />
  <ServicesGrid />
</Layout>
```

## Available Components

- Layout: `Layout`, `LandingPage`
- Sections: `Hero`, `HeroWithForm`, `ServicesGrid`, `ServiceAreas`, `WhyUs`, `CTABanner`, `ContactInfo`, `ContentBlocks`, `AnswerBlock`, `ServiceFAQ`, `CostRangeTable`
- UI: `Header`, `Footer`, `ContactForm`, `QuoteForm`, `ServiceCard`, `RelatedServices`, `Breadcrumb`, `SEO`, `BusinessHours`, `FloatingCTA`, `MapEmbed`, `LandingPageHeader`, `LandingPageHero`, `LandingPageFooter`

## Configuration (`config/business.yaml`)

```yaml
business:
  name: Your Business Name
  tagline: Your Service
  phone: (08) 1234 5678
  email: info@example.com
address:
  street: 123 Main St
  city: Adelaide
  state: SA
  postcode: "5000"
  country: Australia
service:
  main_category: Your Service
  main_location: Adelaide
  radius_km: 30
  center_lat: -34.9285
  center_lng: 138.6007
colors:
  primary: 1E40AF
  secondary: 059669
  accent: DC2626
  cta: FF6B35
hours:
  monday: 8:00 AM - 5:00 PM
footer:
  featured_suburbs:
    - Salisbury
  suburb_selection_mode: best_match   # or all_variations
  suburb_limit: 15
  auto_supplement: true
```

Missing or placeholder contact facts are omitted from rendered actions and LocalBusiness schema. Blank YAML contact fields fall back to `PUBLIC_*` environment variables when provided.

## Footer Suburb Selection

Manual `featured_suburbs` are matched without a service-radius restriction, deduplicated by suburb id, and can use:

- `best_match` (default): chooses the best single match, preferring matches with population data
- `all_variations`: includes every matching variation
- `auto_supplement` (default true): fills to 11 locations via smart selection when fewer are configured
- `suburb_limit`: optional maximum displayed suburbs

Without featured suburbs, up to 11 suburbs are selected from `suburbs.json` (or PostGIS when `POSTGIS_HOST` is configured) using population, regional/commercial center, and distance-ring scoring.

## Utilities

Exports include template processing (`TemplateProcessor`, `ServiceTemplateProcessor`, `LocationTemplateProcessor`), spintax content generation, schema helpers (`buildPageSchema`, `faqEntriesFromAnswerBlocks`, `breadcrumbSchemaFromItems`), cost validation (`validateCostEntry`, `createCostEntrySchema`), Google Places embed helpers, and location/footer selection helpers.

## Development

```bash
npm test          # Node test suite (fixtures and property tests)
npm run typecheck # TypeScript check
npm run build     # No-op: Astro components are consumed directly
```

## License

MIT

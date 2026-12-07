import type { Metadata } from "next";
import Image from "next/image";

import { MediaTile } from "@/components/home/media-tile";
import { ProductRow } from "@/components/home/product-row";
import { AutoPlayVideo } from "@/components/ui/auto-play-video";
import { Link } from "@/components/ui/link";
import { Page } from "@/components/ui/page";
import { shopConfig } from "@/lib/config";
import { buildAlternates, buildOpenGraph } from "@/lib/seo";

const CATEGORY_LABEL_CLASS =
  "bg-gradient-to-t px-(--gutter) pt-16 pb-6 desktop:bg-none desktop:px-9 desktop:pt-0 desktop:pb-6.5";

const CATEGORY_TILES = [
  {
    href: "/collections/womenswear",
    image: "/reference/design-i/home/collection-denim.jpg",
    label: "Shop for Women",
    labelClassName: `${CATEGORY_LABEL_CLASS} from-black/45 via-black/15 to-transparent text-inverse`,
  },
  {
    href: "/collections/menswear",
    image: "/reference/design-i/home/collection-tailoring.jpg",
    label: "Shop for Men",
    labelClassName: `${CATEGORY_LABEL_CLASS} from-paper/85 via-paper/25 to-transparent text-ink`,
  },
];

export async function generateMetadata(): Promise<Metadata> {
  const title = "Everyday Luxury Clothing";
  const description = "Explore featured clothing, curated collections, and seasonal campaigns.";
  return {
    title: `${title} | ${shopConfig.site.name}`,
    description,
    alternates: buildAlternates({ pathname: "/" }),
    openGraph: buildOpenGraph({
      title,
      description,
      url: "/",
      type: "website",
    }),
  };
}

export default function HomePage() {
  return (
    <Page className="-mt-(--header-total-h) pt-0">
      <section aria-label="Campaign" className="relative">
        <div className="relative aspect-[4/5] overflow-hidden bg-surface-strong desktop:aspect-[1440/812]">
          <AutoPlayVideo
            aria-label="Campaign video"
            className="absolute inset-0 size-full object-cover object-[60%_50%] desktop:object-center"
            playbackRate={0.75}
            preload="auto"
            src="/reference/design-i/home/hero.webm"
          />
          <svg
            aria-hidden="true"
            className="pointer-events-none absolute inset-0 size-full opacity-20 mix-blend-overlay"
          >
            <filter id="hero-video-noise">
              <feTurbulence
                baseFrequency="0.8"
                numOctaves="4"
                stitchTiles="stitch"
                type="fractalNoise"
              />
            </filter>
            <rect filter="url(#hero-video-noise)" height="100%" width="100%" />
          </svg>
          <h1 className="sr-only">Control Your Nurrative</h1>
        </div>
      </section>

      <section>
        <h2 className="type-h2 sr-only">New arrivals</h2>
        <ProductRow handle="new-in" variant="home" />
      </section>

      <section>
        <h2 className="type-h2 sr-only">Shop by category</h2>
        <div className="grid tablet:grid-cols-2 tablet:gap-6 tablet:px-6">
          {CATEGORY_TILES.map((tile) => (
            <MediaTile
              className="aspect-square tablet:aspect-[684/700]"
              href={tile.href}
              image={tile.image}
              key={tile.href}
              label={tile.label}
              labelClassName={tile.labelClassName}
            />
          ))}
        </div>
        <Link
          aria-label="Explore the campaign"
          className="relative mx-(--gutter) mt-6 block aspect-[4/3] overflow-hidden bg-ink tablet:aspect-[2/1] desktop:aspect-[1392/369]"
          href="/collections/new-in"
        >
          <Image
            alt=""
            className="object-cover"
            fill
            quality={90}
            sizes="(min-width: 1100px) calc(100vw - 48px), calc(100vw - 32px)"
            src="/reference/design-i/home/banner.jpg"
          />
        </Link>
      </section>
    </Page>
  );
}

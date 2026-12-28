import { ChintamaniTasteHome } from './ChintamaniTasteHome.tsx';
import { useSeoHead } from './JournalAndPolicyViews.tsx';
import type { SeedProduct, SeedVariant } from '../../data/seed-catalog-preview.ts';

export interface HomePageViewProps {
  categories: Array<{ id: string; slug: string; name: string; description: string }>;
  products: SeedProduct[];
  wishlistKeys: Set<string>;
  onNavigate: (path: string) => void;
  onQuickAdd: (product: SeedProduct, variant?: SeedVariant) => void;
  onQuickView: (product: SeedProduct) => void;
  onToggleWishlist: (productIdOrSlug: string, productTitle?: string) => void;
  onOpenSearch: () => void;
  onOpenCraftGuide: () => void;
}

export function HomePageView({
  categories,
  products,
  wishlistKeys,
  onNavigate,
  onQuickAdd,
  onQuickView,
  onToggleWishlist,
}: HomePageViewProps) {
  useSeoHead({
    title: 'Chintamani — Cast Brass & Ritual Objects',
    description:
      'Sand-cast solid brass oil lamps, hand-knotted 108-bead Rudraksha malas, hammered puja thalis, and engraved copper pendants made in India with published gram weights and tax-inclusive INR pricing.',
    canonicalPath: '/',
  });

  return (
    <ChintamaniTasteHome
      categories={categories}
      products={products}
      wishlistKeys={wishlistKeys}
      onNavigate={onNavigate}
      onQuickAdd={onQuickAdd}
      onQuickView={onQuickView}
      onToggleWishlist={onToggleWishlist}
    />
  );
}

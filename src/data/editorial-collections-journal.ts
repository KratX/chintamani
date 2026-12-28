/**
 * Curated CHINTAMANI Collections & Editorial Journal Notes.
 * Pure TypeScript metadata (zero .jpg imports) so both backend services
 * (CatalogStore, CmsSeoStore) and static browser preview share one source of truth.
 */

import { sanitizeCmsDocument, type CmsArticleCategory, type CmsDocument } from '../domain/cms-seo.ts';

export interface CuratedCollectionSeed {
  id: string;
  slug: string;
  title: string;
  description: string;
  status: 'active' | 'draft';
  productSlugs: string[];
  sortOrder: number;
}

export interface PublishedJournalSeed {
  id: string;
  slug: string;
  title: string;
  subtitle: string;
  category: CmsArticleCategory;
  coverImageKey: string;
  excerpt: string;
  contentDoc: CmsDocument;
  readingTimeMinutes: number;
  metaTitle: string;
  metaDescription: string;
  authorName: string;
  publishedAt: string;
}

export const CURATED_COLLECTIONS_SEED: CuratedCollectionSeed[] = [
  {
    id: 'col-daily-sandhya',
    slug: 'daily-sandhya-essentials',
    title: 'Daily Sandhya Essentials',
    description:
      'Foundational solid brass lamps, knotted japa malas, and daily altar vessels shaped for unhurried morning and evening lighting.',
    status: 'active',
    productSlugs: [
      'royal-brass-elephant-diya',
      'hand-cast-sandhya-brass-diya',
      'panchmukhi-rudraksha-japa-mala',
      'compact-daily-sandhya-brass-tray',
      'hand-hammered-pure-copper-kalash-achamani',
      'cast-brass-karpoor-camphor-aarti-spoon',
      'mini-sankalp-brass-ghee-diyas-set-6',
      'architectural-brass-agarbatti-ash-boat',
    ],
    sortOrder: 1,
  },
  {
    id: 'col-temple-fauna',
    slug: 'temple-fauna-and-heritage-motifs',
    title: 'Temple Fauna & Heritage Motifs',
    description:
      'Sculptural sand-cast forms inspired by South and North Indian shrine iconography — led by the hero Elephant Diya, Hamsa swans, Mayura peacocks, and Nandi bells.',
    status: 'active',
    productSlugs: [
      'royal-brass-elephant-diya',
      'hamsa-swan-brass-deepam',
      'twin-peacock-temple-diya',
      'mayura-finial-nilavilakku-brass-lamp',
      'nandi-finial-heavy-brass-sanctuary-bell',
      'solid-brass-gajalakshmi-coin-pendant',
      'kamakshi-relief-cast-brass-deepam',
    ],
    sortOrder: 2,
  },
  {
    id: 'col-sacred-gifting',
    slug: 'griha-pravesh-and-gifting',
    title: 'Griha Pravesh & Sacred Gifting',
    description:
      'Heirloom brass thali ensembles, matched deepam pairs, and engraved copper keepsakes packed plastic-free in rigid kraft boxes.',
    status: 'active',
    productSlugs: [
      'royal-brass-elephant-diya',
      'complete-brass-puja-thali-set',
      'griha-pravesh-7-piece-brass-thali-ensemble',
      'festive-9-piece-brass-aarti-thali',
      'solid-brass-kuber-deepam-pair',
      'fluted-hammered-antique-brass-urli',
      'etched-pure-copper-sri-yantra-altar-plate',
      'engraved-copper-yantra-amulet',
    ],
    sortOrder: 3,
  },
  {
    id: 'col-japa-meditation',
    slug: 'japa-and-meditation',
    title: 'Japa & Contemplative Practice',
    description:
      'Hand-knotted 108-bead Rudraksha, Mysore sandalwood, Vrindavan tulsi, and compact travel malas strung for steady breath and tactile clarity.',
    status: 'active',
    productSlugs: [
      'panchmukhi-rudraksha-japa-mala',
      'six-mukhi-rudraksha-japa-mala',
      'nepali-seven-mukhi-meditation-mala',
      'red-silk-panchmukhi-mala',
      'sandalwood-brass-spacer-mala',
      'mysore-sandalwood-108-japa-mala',
      'vrindavan-shyama-tulsi-japa-mala',
      'rakta-chandan-red-sandalwood-mala',
      'pocket-54-travel-rudraksha-mala',
      'sadhana-27-bead-wrist-japa-mala',
    ],
    sortOrder: 4,
  },
  {
    id: 'col-copper-yantras',
    slug: 'pure-copper-and-sacred-geometry',
    title: 'Pure Copper & Sacred Geometry',
    description:
      'Unlacquered 99.9% copper vessels and deep-etched geometric yantras prepared in Varanasi and Moradabad with honest gram weights.',
    status: 'active',
    productSlugs: [
      'engraved-copper-yantra-amulet',
      'etched-pure-copper-sri-yantra-altar-plate',
      'etched-copper-gayatri-mantra-kavach',
      'hammered-copper-baglamukhi-yantra-plate',
      'pure-copper-vastu-dosh-pocket-plate',
      'pure-copper-surya-mandala-pendant',
      'threaded-pure-copper-cylindrical-kavach-case',
      'pure-copper-panchpatra-udharani-set',
      'engraved-copper-arghya-vessel',
      'hand-wired-copper-link-japa-mala',
    ],
    sortOrder: 5,
  },
  {
    id: 'col-festive-light',
    slug: 'deepawali-and-evening-light',
    title: 'Deepawali & Evening Light',
    description:
      'Heavy-reservoir standing deepams, hanging temple lamps, floating lotus bowls, and sculptural brass diyas built to hold steady flame through dusk.',
    status: 'active',
    productSlugs: [
      'royal-brass-elephant-diya',
      'kuthu-vilakku-standing-brass-deepam',
      'antique-brass-samai-altar-deepam',
      'akhand-jyoti-brass-glass-deepam',
      'hammered-brass-akhand-diya-stand',
      'pancha-aarti-five-wick-brass-lamp',
      'floating-brass-lotus-diya-quartet',
      'lotus-petal-brass-urli-diya',
      'hanging-chain-brass-mandir-deepam',
      'hand-cast-brass-tripod-dhoop-censer',
    ],
    sortOrder: 6,
  },
];

export const PUBLISHED_JOURNAL_SEED: PublishedJournalSeed[] = [
  {
    id: 'art-elephant-lamp-001',
    slug: 'the-elephant-lamp-and-temple-iconography',
    title: 'The Elephant Lamp: Casting Balance, Relief & Warm Evening Light',
    subtitle: 'Why the Gajadipa remains one of the most enduring sculptural lamps on the Indian home altar',
    category: 'craft_heritage',
    coverImageKey: 'royal-elephant-diya',
    excerpt:
      'From the curve of the raised trunk to the center of gravity under a brim-full oil reservoir, casting a solid brass elephant diya asks for patience in both mold and hand finishing.',
    contentDoc: sanitizeCmsDocument({
      type: 'doc',
      version: 1,
      blocks: [
        {
          type: 'paragraph',
          text: 'Across South and Central India, the Gajadipa — a lamp carried gracefully on the raised trunk of a sculpted elephant — has anchored threshold niches and household altars for centuries. Unlike stamped sheet-metal novelty lamps, a true sand-cast elephant diya derives its calm presence from low-slung weight.',
        },
        {
          type: 'heading',
          level: 2,
          text: 'How a Cast Elephant Diya Holds Its Balance',
        },
        {
          type: 'bulletList',
          items: [
            'The body and four planted feet are poured thick enough to counterbalance a filled scalloped oil bowl held forward on the trunk.',
            'Fine caparison patterns on the saddle and ear-folds are chased by hand after casting, capturing dark antique oxidation inside each recess.',
            'A gently flared lip guides the cotton wick upward so the flame clears the sculpted crest without scorching the brass.',
          ],
        },
        {
          type: 'callout',
          tone: 'brass',
          title: 'First Lighting Ritual',
          body: 'Soak an unbleached cotton wick thoroughly in cold-pressed sesame oil or warm ghee for two minutes before lighting. Set the lamp on a flat stone, brass coaster, or wooden tray away from drafts.',
        },
        {
          type: 'quote',
          text: 'Good casting puts the weight where the hand cannot see it — beneath the flame, where stillness begins.',
          attribution: 'Chintamani Foundry Archive · Moradabad',
        },
      ],
    }),
    readingTimeMinutes: 4,
    metaTitle: 'The Elephant Lamp (Gajadipa) Craft Guide | Chintamani Journal',
    metaDescription:
      'Discover how our hero Royal Brass Elephant Diya is sand-cast for balance, chased for antique patina, and lit cleanly for evening sandhya.',
    authorName: 'Chintamani Editorial',
    publishedAt: '2026-03-10T09:00:00.000Z',
  },
  {
    id: 'art-brass-care-001',
    slug: 'caring-for-hand-cast-moradabad-brass',
    title: 'Caring for Hand-Cast Moradabad Brass Without Harsh Polishes',
    subtitle: 'Preserving warm living patina on daily sandhya diyas and puja thalis',
    category: 'brass_care',
    coverImageKey: 'brass-diya',
    excerpt:
      'Traditional sand-cast brass develops a quiet honey patina over years of oil lamps. Learn how tamarind, warm water, and cotton drying preserve heirloom weight without abrasive chemicals.',
    contentDoc: sanitizeCmsDocument({
      type: 'doc',
      version: 1,
      blocks: [
        {
          type: 'paragraph',
          text: 'Every Chintamani brass diya is poured in heavy sand moulds in Moradabad and finished by hand. Unlike thin spun metal coated in synthetic lacquer, honest solid brass responds naturally to sesame oil, camphor smoke, and monsoon humidity.',
        },
        {
          type: 'heading',
          level: 2,
          text: 'Daily Care After Evening Sandhya',
        },
        {
          type: 'bulletList',
          items: [
            'Allow the brass reservoir to cool completely before lifting spent cotton wicks.',
            'Wash gently with warm water and mild soap to clear soot before it carbonizes.',
            'Dry thoroughly with a soft, lint-free cotton cloth — lingering water droplets leave mineral rings.',
          ],
        },
        {
          type: 'callout',
          tone: 'brass',
          title: 'Why We Skip Chemical Lacquers',
          body: 'Clear synthetic lacquers peel and scorch when exposed to a live diya flame. Unlacquered heavy brass can be refreshed gently with tamarind pulp or pitambari whenever you wish to restore bright festival lustre.',
        },
        {
          type: 'quote',
          text: 'A lamp kept clean with care outlives three generations on the same household altar.',
          attribution: 'Chintamani Craft Notes · Moradabad',
        },
      ],
    }),
    readingTimeMinutes: 3,
    metaTitle: 'Caring for Hand-Cast Moradabad Brass | Chintamani Journal',
    metaDescription:
      'How to clean and preserve solid hand-cast brass diyas and puja thalis using warm water, tamarind, and dry cotton without harsh lacquer.',
    authorName: 'Chintamani Editorial',
    publishedAt: '2026-01-15T09:00:00.000Z',
  },
  {
    id: 'art-rudraksha-002',
    slug: 'choosing-authentic-nepali-rudraksha',
    title: 'Understanding Five-Mukhi Nepali Rudraksha: Density, Faces & Knotting',
    subtitle: 'What honest physical inspection looks like before a mala reaches your home',
    category: 'rudraksha_guide',
    coverImageKey: 'rudraksha-mala',
    excerpt:
      'How natural Panchmukhi Elaeocarpus ganitrus beads differ from carved imitations, why traditional hand-knotting protects each bead, and how to care for organic seed malas.',
    contentDoc: sanitizeCmsDocument({
      type: 'doc',
      version: 1,
      blocks: [
        {
          type: 'paragraph',
          text: 'A genuine Five-Mukhi Nepali Rudraksha carries five natural vertical clefts (mukhis) running cleanly from apex to base without glued seams or artificial drilling lines.',
        },
        {
          type: 'heading',
          level: 2,
          text: 'Three Factual Checks We Perform',
        },
        {
          type: 'bulletList',
          items: [
            'Visual seam check under magnification to confirm continuous organic partitions.',
            'Consistent 7–8 mm bead sizing paired with durable cotton thread knotting between all 108 beads plus guru bead.',
            'No synthetic dye baths — natural warm brown tones deepen slightly with light sandalwood or sesame oiling.',
          ],
        },
        {
          type: 'callout',
          tone: 'emerald',
          title: 'Organic Care Reminder',
          body: 'Remove your Rudraksha mala before bathing with soap or shampoo. Store in its breathable cotton pouch away from damp bathroom shelves.',
        },
      ],
    }),
    readingTimeMinutes: 3,
    metaTitle: 'Authentic Five-Mukhi Nepali Rudraksha Guide | Chintamani',
    metaDescription:
      'Factual inspection guide for genuine 108-bead Nepali Rudraksha malas: mukhi clefts, hand-knotting, and organic care.',
    authorName: 'Chintamani Editorial',
    publishedAt: '2026-02-04T09:00:00.000Z',
  },
  {
    id: 'art-sandhya-altar-004',
    slug: 'designing-a-quiet-daily-sandhya-altar',
    title: 'Designing a Quiet Daily Sandhya Altar for Modern Indian Homes',
    subtitle: 'Proportion, flame safety, and selecting four honest objects that earn their place',
    category: 'ritual_etiquette',
    coverImageKey: 'hv-altar-plate',
    excerpt:
      'A calm altar does not need clutter. Pairing one weighted brass lamp, a hammered water vessel, a crisp bell, and a clean ash tray turns five evening minutes into an anchor.',
    contentDoc: sanitizeCmsDocument({
      type: 'doc',
      version: 1,
      blocks: [
        {
          type: 'paragraph',
          text: 'Urban apartments often place a home shrine beside shelving, kitchen steam, or narrow hallway alcoves. Starting with fewer, heavier vessels keeps cleaning effortless and reduces accidental tipping.',
        },
        {
          type: 'heading',
          level: 2,
          text: 'Four-Object Foundation',
        },
        {
          type: 'bulletList',
          items: [
            'Primary flame: a weighted Sandhya or Royal Elephant Diya resting on natural stone or brass.',
            'Water offering: a pure copper achamani kalash or panchpatra rinsed fresh each morning.',
            'Sound marker: a cast lotus or Nandi brass ghanti with a clear bronze ring.',
            'Scent vessel: a slender brass ash boat or perforated tripod dhoop burner placed upwind of curtains.',
          ],
        },
        {
          type: 'quote',
          text: 'Leave open space around the lamp so light can travel across wood, lime plaster, and brass.',
          attribution: 'Chintamani Studio Notes · Mumbai',
        },
      ],
    }),
    readingTimeMinutes: 4,
    metaTitle: 'Designing a Quiet Daily Sandhya Altar | Chintamani Journal',
    metaDescription:
      'Practical guide to proportion, flame placement, and choosing four lasting brass and copper essentials for a calm home altar.',
    authorName: 'Chintamani Editorial',
    publishedAt: '2026-02-22T09:00:00.000Z',
  },
  {
    id: 'art-copper-patina-005',
    slug: 'why-unlacquered-copper-patinates',
    title: 'Why Unlacquered Pure Copper Darkens — And How to Refresh It in Two Minutes',
    subtitle: 'Understanding oxidation on kalash vessels, panchpatras, and etched yantra plates',
    category: 'brass_care',
    coverImageKey: 'copper-kalash-lota',
    excerpt:
      'Real 99.9% copper reacts honestly with air, moisture, and the warmth of skin. Here is why dark spots confirm purity — and how lemon and fine salt restore its glow.',
    contentDoc: sanitizeCmsDocument({
      type: 'doc',
      version: 1,
      blocks: [
        {
          type: 'paragraph',
          text: 'Within days of leaving our workshop, unlacquered pure copper begins shifting from bright rose-gold toward warm terracotta and muted bronze. That thin oxide layer is harmless and expected on every genuine kalash, arghya vessel, and etched kavach.',
        },
        {
          type: 'heading',
          level: 2,
          text: 'Gentle Home Refresh',
        },
        {
          type: 'bulletList',
          items: [
            'Rub a cut lemon half dipped lightly in fine salt across the exterior surface — avoid scouring etched grooves aggressively.',
            'Rinse immediately under cool running water so citrus acidity does not linger.',
            'Buff dry with a soft cotton towel to slow fresh water-spotting.',
          ],
        },
        {
          type: 'callout',
          tone: 'emerald',
          title: 'Inside Water Vessels',
          body: 'Do not store acidic juices or salted liquids in copper vessels. Rinse with clean water each evening and let the vessel air-dry inverted on a cotton cloth.',
        },
      ],
    }),
    readingTimeMinutes: 3,
    metaTitle: 'Pure Copper Patina & Cleaning Guide | Chintamani Journal',
    metaDescription:
      'Learn why pure copper kalash sets and etched yantra plates naturally darken and how to restore lustre safely with lemon and salt.',
    authorName: 'Chintamani Editorial',
    publishedAt: '2026-03-02T09:00:00.000Z',
  },
  {
    id: 'art-wood-and-mukhi-006',
    slug: 'six-and-seven-mukhi-rudraksha-and-wood-malas',
    title: 'Choosing Between Five-, Six- & Seven-Mukhi Rudraksha, Sandalwood & Tulsi',
    subtitle: 'Comparing bead weight, surface warmth, and daily wear durability across japa malas',
    category: 'rudraksha_guide',
    coverImageKey: 'mysore-sandalwood-mala',
    excerpt:
      'From dense Nepali Rudraksha to feather-light Vrindavan tulsi and fragrant Mysore sandalwood, each natural material settles differently between thumb and index finger.',
    contentDoc: sanitizeCmsDocument({
      type: 'doc',
      version: 1,
      blocks: [
        {
          type: 'paragraph',
          text: 'While Panchmukhi Rudraksha remains the classic daily choice for 108-bead japa, many practitioners keep a second mala in lighter wood or a shorter 54-bead travel loop for unhurried mornings away from home.',
        },
        {
          type: 'heading',
          level: 2,
          text: 'Comparing Tactile Feel',
        },
        {
          type: 'bulletList',
          items: [
            'Rudraksha (5-, 6-, 7-mukhi): deeply textured, naturally weighted, grips effortlessly during slow counting.',
            'Mysore Sandalwood: cool, silky grain with a gentle natural aroma that softens over years of handling.',
            'Vrindavan Shyama Tulsi: ultra-light dark wood suited for effortless daily neck wear and dry meditation spaces.',
            'Kamal Gatta (lotus seed): smooth matte black-brown oval beads traditionally paired with Lakshmi worship.',
          ],
        },
        {
          type: 'callout',
          tone: 'brass',
          title: 'Travel & Storage Tip',
          body: 'Keep sandalwood malas sealed inside a breathable cotton pouch between sessions so their natural wood oil scent dissipates far more slowly.',
        },
      ],
    }),
    readingTimeMinutes: 4,
    metaTitle: 'Rudraksha vs Sandalwood & Tulsi Malas | Chintamani Journal',
    metaDescription:
      'Practical comparison of Five-, Six-, and Seven-Mukhi Rudraksha, Mysore sandalwood, Vrindavan tulsi, and lotus seed japa malas.',
    authorName: 'Chintamani Editorial',
    publishedAt: '2026-03-18T09:00:00.000Z',
  },
];

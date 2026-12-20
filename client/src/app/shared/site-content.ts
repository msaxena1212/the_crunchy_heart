import { BULK_MOQ_KG } from '../bulk/bulk.data';
import { STORE_POLICY } from './store-policy';

/** Shared copy for the homepage teasers and the standalone /faq, /our-story and /gifting pages. */
export interface SiteFaq {
  q: string;
  a: string;
}

export const HOME_FAQS: SiteFaq[] = [
    {
      q: 'What makes 6+ Suta Jumbo Makhana different from regular lotus seeds?',
      a: 'Suta is the authentic size-grading measurement in Mithilanchal (Bihar). 6+ Suta represents the highest export quality — jumbo in diameter, uniformly popped, and remarkably light and fluffy with almost zero bitter unpopped kernels.'
    },
    {
      q: 'Where do your makhana, dry fruits and spices come from?',
      a: 'Our makhana comes from farmer collectives across the wetlands of Darbhanga and Madhubani in Bihar, India\'s GI-tagged home of Mithila Makhana. Our dry fruits and spices are sourced from trusted growing regions and packers, and each product page lists its origin.'
    },
    {
      q: 'Are your flavoured fox nuts fried or roasted?',
      a: '100% slow dry-roasted, never fried! We use zero palm oil, zero artificial colors, and no trans fats. You get full superfood nutrition and guilt-free crunch in every bite.'
    },
    {
      q: 'Can I consume your Makhana during religious fasts (Vrat)?',
      a: 'Absolutely! Raw Makhana is a pure, satvik superfood revered for fasting during Navratri, Shivratri, and Ekadashi. For fasting cravings, we recommend our Raw Makhana varieties and Himalayan Pink Salt.'
    },
    {
      q: 'What is the difference between your almond grades?',
      a: 'Mamra almonds are small, curved and naturally rich in oil, prized for taste and nutrition. Gurbandi almonds are small and flavourful too. California almonds (Premium and Regular) are larger, milder and great for everyday snacking and cooking. Each product page explains its grade.'
    },
    {
      q: 'How should I store makhana, dry fruits and spices?',
      a: 'Keep every pack sealed in a cool, dry place away from sunlight. Makhana can be re-crisped in a dry pan for 60 seconds in humid weather. In summer, dry fruits keep best in the fridge, and whole spices hold their aroma longer than ground ones, so grind small batches as you need them.'
    },
    {
      q: 'How fast is delivery and can I place bulk / corporate gifting orders?',
      a: `Orders are dispatched within ${STORE_POLICY.dispatchSla} and delivered across India in ${STORE_POLICY.deliveryWindow}. Orders of ₹${STORE_POLICY.freeShippingThreshold} and above ship free; below that a flat ₹${STORE_POLICY.flatShipping} applies. Bulk and wholesale orders start at ${BULK_MOQ_KG} kg; for bulk or bespoke wedding/corporate gifting hampers, see our Bulk page or message us on WhatsApp for a quote.`
    }
  ];

/** Extra questions shown on the full /faq page, grouped by topic. */
export const FAQ_GROUPS: { topic: string; items: SiteFaq[] }[] = [
  { topic: 'Products & sourcing', items: HOME_FAQS.slice(0, 5) },
  {
    topic: 'Orders, shipping & payment',
    items: [
      HOME_FAQS[HOME_FAQS.length - 1],
      {
        q: 'How much is shipping?',
        a: `${STORE_POLICY.freeShippingLine}. ${STORE_POLICY.flatShippingLine}`,
      },
      {
        q: 'Are prices inclusive of GST?',
        a: 'Yes. All prices on the site are inclusive of GST. Your invoice shows the GST amount separately.',
      },
      {
        q: 'Can I cancel my order?',
        a: 'You can cancel from your order page before it is shipped. Prepaid orders cancelled before dispatch are refunded in full to the original payment method.',
      },
    ],
  },
  {
    topic: 'Storage, returns & support',
    items: [
      HOME_FAQS[HOME_FAQS.length - 2],
      {
        q: 'What if my order arrives damaged or wrong?',
        a: 'Message us within 48 hours of delivery with photos and we will replace it or refund you. For hygiene reasons we cannot accept returns of opened food products.',
      },
      {
        q: 'How do I raise a complaint?',
        a: 'Email our Grievance Officer (details in the footer and on the Grievance Redressal page). We acknowledge complaints within 48 hours and aim to resolve them within 30 days.',
      },
    ],
  },
  {
    topic: 'Bulk & gifting',
    items: [
      {
        q: 'What is the minimum bulk order?',
        a: `Bulk and wholesale orders start at ${BULK_MOQ_KG} kg. See the Bulk & Wholesale page for grades and rates.`,
      },
      {
        q: 'Do you make custom wedding or corporate gift hampers?',
        a: 'Yes. Message us on WhatsApp with the quantity, budget and date and we will send options and a quote.',
      },
    ],
  },
];

export const STORY_PARAGRAPHS = [
  'The Crunchy Heart was created around one simple idea: everyday food should feel good.',
  "We believe good food doesn't need to be complicated. It needs to be thoughtfully sourced, carefully packed and genuinely enjoyable.",
  'We started with Mithila makhana from the wetlands of Bihar, and grew into a full pantry of grade-sorted dry fruits, single-origin spices, seeds and heritage millets.',
  "That's why we're building a wholesome pantry brand that keeps things simple, honest and delicious, whether it's a snack, a family recipe or a festive gift.",
];

export const WHATSAPP_NUMBER = '918800537383';

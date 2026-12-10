import { City, SeatTier, SnackItem, Theatre } from '../types/cinema';

export const CITIES: { name: City; tag: string }[] = [
  { name: 'Mumbai', tag: 'Maharashtra' },
  { name: 'Kolkata', tag: 'West Bengal' },
  { name: 'Chennai', tag: 'Tamil Nadu' },
  { name: 'Hyderabad', tag: 'Telangana' },
  { name: 'Bengaluru', tag: 'Karnataka' },
  { name: 'Kochi', tag: 'Kerala' },
  { name: 'Delhi NCR', tag: 'National Capital' },
];

export const THEATRES: Theatre[] = [
  // Mumbai
  {
    id: 'th-mum-1',
    name: 'PVR ICON: Phoenix Palladium',
    chain: 'PVR ICON',
    city: 'Mumbai',
    area: 'Lower Parel',
    distanceKm: 3.4,
    amenities: ['IMAX Laser', 'Dolby Atmos', 'Recliners', 'Gourmet F&B'],
    cancellationAvailable: true,
    showtimes: [
      { id: 's1', time: '10:15 AM', format: 'IMAX 2D', screen: 'IMAX Audi 1', availability: 'available', priceMultiplier: 1.45, occupiedSeed: 12 },
      { id: 's2', time: '01:40 PM', format: 'Dolby Atmos', screen: 'Audi 3', availability: 'filling-fast', priceMultiplier: 1.15, occupiedSeed: 37 },
      { id: 's3', time: '05:10 PM', format: '4DX', screen: '4DX Arena', availability: 'available', priceMultiplier: 1.35, occupiedSeed: 19 },
      { id: 's4', time: '08:30 PM', format: 'IMAX 2D', screen: 'IMAX Audi 1', availability: 'almost-full', priceMultiplier: 1.5, occupiedSeed: 58 },
      { id: 's5', time: '11:15 PM', format: '2D', screen: 'Audi 5', availability: 'available', priceMultiplier: 1.0, occupiedSeed: 8 },
    ],
  },
  {
    id: 'th-mum-2',
    name: 'INOX Insignia: Maison Jio World',
    chain: 'INOX Insignia',
    city: 'Mumbai',
    area: 'Bandra Kurla Complex',
    distanceKm: 6.1,
    amenities: ['Laser Projection', 'Butler Service', 'Dolby Atmos'],
    cancellationAvailable: true,
    showtimes: [
      { id: 's6', time: '11:00 AM', format: 'Dolby Atmos', screen: 'Insignia 1', availability: 'available', priceMultiplier: 1.3, occupiedSeed: 14 },
      { id: 's7', time: '03:20 PM', format: '2D', screen: 'Insignia 2', availability: 'available', priceMultiplier: 1.1, occupiedSeed: 22 },
      { id: 's8', time: '07:45 PM', format: 'Dolby Atmos', screen: 'Insignia 1', availability: 'filling-fast', priceMultiplier: 1.35, occupiedSeed: 44 },
    ],
  },

  // Kolkata
  {
    id: 'th-kol-1',
    name: 'INOX South City Mall',
    chain: 'INOX Insignia',
    city: 'Kolkata',
    area: 'Prince Anwar Shah Rd',
    distanceKm: 4.8,
    amenities: ['IMAX 2D', 'Insignia Lounge', 'Dolby Atmos'],
    cancellationAvailable: true,
    showtimes: [
      { id: 's9', time: '10:30 AM', format: '2D', screen: 'Audi 1', availability: 'available', priceMultiplier: 0.9, occupiedSeed: 16 },
      { id: 's10', time: '02:00 PM', format: 'IMAX 2D', screen: 'IMAX', availability: 'filling-fast', priceMultiplier: 1.35, occupiedSeed: 39 },
      { id: 's11', time: '06:15 PM', format: 'Dolby Atmos', screen: 'Audi 2', availability: 'almost-full', priceMultiplier: 1.1, occupiedSeed: 53 },
      { id: 's12', time: '09:40 PM', format: '2D', screen: 'Audi 4', availability: 'available', priceMultiplier: 0.95, occupiedSeed: 11 },
    ],
  },
  {
    id: 'th-kol-2',
    name: 'PVR Mani Square & Heritage Hall',
    chain: 'PVR ICON',
    city: 'Kolkata',
    area: 'EM Bypass',
    distanceKm: 2.3,
    amenities: ['4DX', 'Dolby 7.1', 'M-Ticket'],
    cancellationAvailable: false,
    showtimes: [
      { id: 's13', time: '11:45 AM', format: '2D', screen: 'Screen 2', availability: 'available', priceMultiplier: 0.85, occupiedSeed: 9 },
      { id: 's14', time: '04:05 PM', format: '4DX', screen: '4DX', availability: 'available', priceMultiplier: 1.25, occupiedSeed: 25 },
      { id: 's15', time: '08:15 PM', format: 'Dolby Atmos', screen: 'Screen 1', availability: 'filling-fast', priceMultiplier: 1.05, occupiedSeed: 41 },
    ],
  },

  // Chennai
  {
    id: 'th-che-1',
    name: 'PVR Sathyam Cinemas',
    chain: 'LUXE',
    city: 'Chennai',
    area: 'Royapettah',
    distanceKm: 2.1,
    amenities: ['Dolby Atmos', 'Iconic Butter Popcorn', '4K RGB Laser'],
    cancellationAvailable: true,
    showtimes: [
      { id: 's16', time: '09:45 AM', format: 'Dolby Atmos', screen: 'Sathyam Main', availability: 'filling-fast', priceMultiplier: 0.95, occupiedSeed: 42 },
      { id: 's17', time: '01:30 PM', format: '2D', screen: 'Santham', availability: 'available', priceMultiplier: 0.85, occupiedSeed: 18 },
      { id: 's18', time: '06:00 PM', format: 'Dolby Atmos', screen: 'Sathyam Main', availability: 'almost-full', priceMultiplier: 1.0, occupiedSeed: 61 },
      { id: 's19', time: '10:00 PM', format: '2D', screen: 'Seasons', availability: 'available', priceMultiplier: 0.9, occupiedSeed: 21 },
    ],
  },
  {
    id: 'th-che-2',
    name: 'Cinepolis VIP: Nexus Vijaya',
    chain: 'Cinepolis VIP',
    city: 'Chennai',
    area: 'Vadapalani',
    distanceKm: 5.7,
    amenities: ['IMAX 2D', '4DX', 'VIP Recliners'],
    cancellationAvailable: true,
    showtimes: [
      { id: 's20', time: '11:15 AM', format: 'IMAX 2D', screen: 'IMAX', availability: 'available', priceMultiplier: 1.3, occupiedSeed: 15 },
      { id: 's21', time: '03:45 PM', format: '4DX', screen: '4DX', availability: 'available', priceMultiplier: 1.25, occupiedSeed: 29 },
      { id: 's22', time: '08:00 PM', format: 'IMAX 2D', screen: 'IMAX', availability: 'filling-fast', priceMultiplier: 1.35, occupiedSeed: 47 },
    ],
  },

  // Hyderabad
  {
    id: 'th-hyd-1',
    name: 'AMB Cinemas: Gachibowli',
    chain: 'LUXE',
    city: 'Hyderabad',
    area: 'Gachibowli',
    distanceKm: 6.4,
    amenities: ['M-Laser', 'Dolby Atmos', 'VIP Lounges'],
    cancellationAvailable: true,
    showtimes: [
      { id: 's23', time: '10:00 AM', format: 'Dolby Atmos', screen: 'Screen 1 (Laser)', availability: 'available', priceMultiplier: 1.05, occupiedSeed: 20 },
      { id: 's24', time: '01:50 PM', format: '2D', screen: 'Screen 4', availability: 'available', priceMultiplier: 0.9, occupiedSeed: 13 },
      { id: 's25', time: '06:30 PM', format: 'Dolby Atmos', screen: 'Screen 1 (Laser)', availability: 'almost-full', priceMultiplier: 1.15, occupiedSeed: 59 },
      { id: 's26', time: '10:15 PM', format: '4DX', screen: 'Screen 6', availability: 'filling-fast', priceMultiplier: 1.3, occupiedSeed: 38 },
    ],
  },
  {
    id: 'th-hyd-2',
    name: 'Prasads Multiplex: PCX Screen',
    chain: 'Heritage',
    city: 'Hyderabad',
    area: 'Necklace Road',
    distanceKm: 2.9,
    amenities: ['Giant PCX Screen', 'Dolby Atmos', 'Food Court'],
    cancellationAvailable: false,
    showtimes: [
      { id: 's27', time: '11:30 AM', format: 'IMAX 2D', screen: 'PCX Giant', availability: 'filling-fast', priceMultiplier: 1.25, occupiedSeed: 40 },
      { id: 's28', time: '04:15 PM', format: '2D', screen: 'Audi 2', availability: 'available', priceMultiplier: 0.9, occupiedSeed: 17 },
      { id: 's29', time: '08:45 PM', format: 'IMAX 2D', screen: 'PCX Giant', availability: 'almost-full', priceMultiplier: 1.3, occupiedSeed: 64 },
    ],
  },

  // Bengaluru
  {
    id: 'th-blr-1',
    name: 'PVR Director’s Cut: Rex',
    chain: 'PVR ICON',
    city: 'Bengaluru',
    area: 'Brigade Road',
    distanceKm: 1.9,
    amenities: ['Director’s Cut', 'Dolby Atmos', '4K Laser'],
    cancellationAvailable: true,
    showtimes: [
      { id: 's30', time: '10:45 AM', format: 'IMAX 2D', screen: 'IMAX Laser', availability: 'available', priceMultiplier: 1.4, occupiedSeed: 19 },
      { id: 's31', time: '02:30 PM', format: 'Dolby Atmos', screen: 'Rex 1', availability: 'filling-fast', priceMultiplier: 1.15, occupiedSeed: 35 },
      { id: 's32', time: '07:00 PM', format: 'IMAX 2D', screen: 'IMAX Laser', availability: 'almost-full', priceMultiplier: 1.45, occupiedSeed: 55 },
      { id: 's33', time: '10:30 PM', format: '4DX', screen: '4DX', availability: 'available', priceMultiplier: 1.3, occupiedSeed: 14 },
    ],
  },
  {
    id: 'th-blr-2',
    name: 'INOX: Mantri Square',
    chain: 'INOX Insignia',
    city: 'Bengaluru',
    area: 'Malleshwaram',
    distanceKm: 5.2,
    amenities: ['ICE Immersive', 'Dolby Atmos', 'M-Ticket'],
    cancellationAvailable: true,
    showtimes: [
      { id: 's34', time: '11:20 AM', format: '2D', screen: 'Audi 2', availability: 'available', priceMultiplier: 0.95, occupiedSeed: 12 },
      { id: 's35', time: '03:50 PM', format: 'ICE', screen: 'ICE Screen', availability: 'available', priceMultiplier: 1.25, occupiedSeed: 24 },
      { id: 's36', time: '08:10 PM', format: 'Dolby Atmos', screen: 'Audi 1', availability: 'filling-fast', priceMultiplier: 1.1, occupiedSeed: 45 },
    ],
  },

  // Kochi
  {
    id: 'th-koc-1',
    name: 'PVR: Lulu Mall',
    chain: 'PVR ICON',
    city: 'Kochi',
    area: 'Edappally',
    distanceKm: 3.1,
    amenities: ['P[XL]', '4DX', 'Dolby Atmos'],
    cancellationAvailable: true,
    showtimes: [
      { id: 's37', time: '10:00 AM', format: 'Dolby Atmos', screen: 'P[XL] 1', availability: 'available', priceMultiplier: 1.1, occupiedSeed: 18 },
      { id: 's38', time: '01:45 PM', format: '2D', screen: 'Audi 3', availability: 'available', priceMultiplier: 0.9, occupiedSeed: 21 },
      { id: 's39', time: '06:20 PM', format: '4DX', screen: '4DX', availability: 'filling-fast', priceMultiplier: 1.25, occupiedSeed: 43 },
      { id: 's40', time: '09:50 PM', format: 'Dolby Atmos', screen: 'P[XL] 1', availability: 'almost-full', priceMultiplier: 1.15, occupiedSeed: 57 },
    ],
  },

  // Delhi NCR
  {
    id: 'th-del-1',
    name: 'PVR Director’s Cut: Ambience',
    chain: 'PVR ICON',
    city: 'Delhi NCR',
    area: 'Vasant Kunj',
    distanceKm: 4.5,
    amenities: ['IMAX Laser', 'LUXE Lounge', 'Dolby Atmos'],
    cancellationAvailable: true,
    showtimes: [
      { id: 's41', time: '10:30 AM', format: 'IMAX 2D', screen: 'IMAX', availability: 'available', priceMultiplier: 1.4, occupiedSeed: 16 },
      { id: 's42', time: '03:00 PM', format: 'Dolby Atmos', screen: 'DC 2', availability: 'available', priceMultiplier: 1.2, occupiedSeed: 27 },
      { id: 's43', time: '07:30 PM', format: 'IMAX 2D', screen: 'IMAX', availability: 'almost-full', priceMultiplier: 1.45, occupiedSeed: 60 },
    ],
  },
];

export const SEAT_TIERS: SeatTier[] = [
  {
    id: 'RECLINER',
    label: 'ROYAL RECLINER',
    basePrice: 580,
    rows: ['A', 'B'],
  },
  {
    id: 'PRIME',
    label: 'PRIME EXECUTIVE',
    basePrice: 340,
    rows: ['C', 'D', 'E', 'F'],
  },
  {
    id: 'CLASSIC',
    label: 'CLASSIC',
    basePrice: 210,
    rows: ['G', 'H', 'J'],
  },
];

export const SNACKS: SnackItem[] = [
  {
    id: 'snk-1',
    name: 'Salted & Caramel Duo Popcorn',
    description: 'Large tub (180g) half gourmet caramel, half classic cinema butter',
    price: 390,
    category: 'Popcorn',
    imageUrl: 'https://images.unsplash.com/photo-1578849278619-e73505e9610f?auto=format&fit=crop&w=420&q=65&fm=webp',
    tag: 'Bestseller',
    isVeg: true,
    calories: '540 kcal',
  },
  {
    id: 'snk-2',
    name: 'Loaded Jalapeño Nachos',
    description: 'Crispy corn tortilla chips with warm aged cheddar & salsa dip',
    price: 310,
    category: 'Snacks',
    imageUrl: 'https://images.unsplash.com/photo-1513456852971-30c0b8199d4d?auto=format&fit=crop&w=420&q=65&fm=webp',
    tag: 'Fan Favorite',
    isVeg: true,
    calories: '420 kcal',
  },
  {
    id: 'snk-3',
    name: 'District Couple Combo',
    description: '1 Large Butter Popcorn + 2 Chilled Colas (500ml)',
    price: 620,
    category: 'Combos',
    imageUrl: 'https://images.unsplash.com/photo-1585647347483-22b66260dfff?auto=format&fit=crop&w=420&q=65&fm=webp',
    tag: 'Save ₹140',
    isVeg: true,
    calories: '780 kcal',
  },
  {
    id: 'snk-4',
    name: 'Peri-Peri Paneer Tikka Wrap',
    description: 'Warm grilled flatbread with smoky paneer & mint mayo',
    price: 280,
    category: 'Snacks',
    imageUrl: 'https://images.unsplash.com/photo-1626700051175-6818013e1d4f?auto=format&fit=crop&w=420&q=65&fm=webp',
    isVeg: true,
    calories: '360 kcal',
  },
  {
    id: 'snk-5',
    name: 'Truffle & Herb Crispy Fries',
    description: 'Golden hand-cut fries tossed in parmesan & truffle seasoning',
    price: 250,
    category: 'Snacks',
    imageUrl: 'https://images.unsplash.com/photo-1573080496219-bb080dd4f877?auto=format&fit=crop&w=420&q=65&fm=webp',
    isVeg: true,
    calories: '390 kcal',
  },
  {
    id: 'snk-6',
    name: 'Belgian Iced Mocha',
    description: 'Single-origin espresso blended with dark chocolate & chilled milk',
    price: 240,
    category: 'Beverages',
    imageUrl: 'https://images.unsplash.com/photo-1461023058943-07fcbe16d735?auto=format&fit=crop&w=420&q=65&fm=webp',
    tag: 'Chilled',
    isVeg: true,
    calories: '210 kcal',
  },
];

export const PROMO_CODES: Record<string, { discountPercent: number; maxDiscount: number; label: string }> = {
  DISTRICT20: { discountPercent: 20, maxDiscount: 200, label: '20% off up to ₹200' },
  FIRSTSHOW: { discountPercent: 25, maxDiscount: 250, label: '25% off up to ₹250' },
  BMS100: { discountPercent: 15, maxDiscount: 150, label: '15% off up to ₹150' },
};

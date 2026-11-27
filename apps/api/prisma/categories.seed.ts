import type { AttributeField } from '@be3li/shared';

/**
 * التصنيفات المبدئية. المنصة بتقبل كل شيء ما عدا الأكل والمطاعم، فما في تصنيف إلهم.
 * الإدارة بتعدّل وبتضيف من لوحة الإدارة بعدين؛ هذا الملف للتأسيس فقط.
 */
export interface SeedCategory {
  slug: string;
  nameAr: string;
  nameEn: string;
  icon: string;
  isRealEstate?: boolean;
  attributes?: AttributeField[];
  children?: [slug: string, nameAr: string, nameEn: string][];
}

const select = (
  key: string,
  labelAr: string,
  labelEn: string,
  options: [value: string, ar: string, en: string][],
  required = false,
): AttributeField => ({
  key,
  labelAr,
  labelEn,
  type: 'select',
  ...(required ? { required: true } : {}),
  options: options.map(([value, ar, en]) => ({ value, labelAr: ar, labelEn: en })),
});
const text = (key: string, labelAr: string, labelEn: string, required = false): AttributeField => ({
  key, labelAr, labelEn, type: 'text', ...(required ? { required: true } : {}),
});
const number = (key: string, labelAr: string, labelEn: string, unit?: string, required = false): AttributeField => ({
  key, labelAr, labelEn, type: 'number', ...(unit ? { unit } : {}), ...(required ? { required: true } : {}),
});

export const SEED_CATEGORIES: SeedCategory[] = [
  {
    slug: 'vehicles', nameAr: 'سيارات ومركبات', nameEn: 'Vehicles', icon: 'car',
    attributes: [
      text('make', 'الشركة المصنّعة', 'Make', true),
      text('model', 'الموديل', 'Model', true),
      number('year', 'سنة الصنع', 'Year', undefined, true),
      number('mileage', 'الكيلومترات', 'Mileage', 'km'),
      select('transmission', 'ناقل الحركة', 'Transmission', [['automatic', 'أوتوماتيك', 'Automatic'], ['manual', 'عادي', 'Manual']]),
      select('fuel', 'نوع الوقود', 'Fuel', [['petrol', 'بنزين', 'Petrol'], ['diesel', 'ديزل', 'Diesel'], ['hybrid', 'هايبرد', 'Hybrid'], ['electric', 'كهرباء', 'Electric']]),
    ],
    children: [
      ['cars', 'سيارات', 'Cars'],
      ['motorcycles', 'دراجات نارية', 'Motorcycles'],
      ['trucks', 'شاحنات وباصات', 'Trucks & buses'],
      ['vehicle-parts', 'قطع غيار وإكسسوارات', 'Parts & accessories'],
    ],
  },
  {
    slug: 'real-estate', nameAr: 'عقارات', nameEn: 'Real estate', icon: 'building', isRealEstate: true,
    attributes: [
      select('offer', 'نوع العرض', 'Offer', [['sale', 'للبيع', 'For sale'], ['rent', 'للإيجار', 'For rent']], true),
      number('area', 'المساحة', 'Area', 'm²', true),
      number('rooms', 'عدد الغرف', 'Rooms'),
      number('bathrooms', 'عدد الحمامات', 'Bathrooms'),
      number('floor', 'الطابق', 'Floor'),
    ],
    children: [
      ['apartments', 'شقق', 'Apartments'],
      ['houses', 'بيوت وفلل', 'Houses & villas'],
      ['land', 'أراضي', 'Land'],
      ['commercial-property', 'محلات ومكاتب', 'Shops & offices'],
    ],
  },
  {
    slug: 'mobiles', nameAr: 'موبايلات وتابلت', nameEn: 'Mobiles & tablets', icon: 'phone',
    attributes: [
      text('brand', 'الماركة', 'Brand', true),
      text('model', 'الموديل', 'Model'),
      number('storage', 'الذاكرة', 'Storage', 'GB'),
    ],
    children: [
      ['mobile-phones', 'موبايلات', 'Mobile phones'],
      ['tablets', 'تابلت', 'Tablets'],
      ['mobile-accessories', 'إكسسوارات', 'Accessories'],
    ],
  },
  {
    slug: 'electronics', nameAr: 'إلكترونيات', nameEn: 'Electronics', icon: 'monitor',
    attributes: [text('brand', 'الماركة', 'Brand')],
    children: [
      ['computers', 'كمبيوتر ولابتوب', 'Computers & laptops'],
      ['tv-audio', 'تلفزيونات وصوتيات', 'TV & audio'],
      ['cameras', 'كاميرات', 'Cameras'],
      ['gaming', 'ألعاب فيديو', 'Video games'],
    ],
  },
  {
    slug: 'home-appliances', nameAr: 'أجهزة منزلية', nameEn: 'Home appliances', icon: 'appliance',
    attributes: [text('brand', 'الماركة', 'Brand')],
    children: [
      ['large-appliances', 'أجهزة كبيرة', 'Large appliances'],
      ['small-appliances', 'أجهزة صغيرة', 'Small appliances'],
      ['heating-cooling', 'تدفئة وتكييف', 'Heating & cooling'],
    ],
  },
  {
    slug: 'furniture', nameAr: 'أثاث ومنزل', nameEn: 'Furniture & home', icon: 'sofa',
    children: [
      ['living-room', 'غرف جلوس', 'Living room'],
      ['bedroom', 'غرف نوم', 'Bedroom'],
      ['office-furniture', 'أثاث مكتبي', 'Office furniture'],
      ['home-decor', 'ديكور وإضاءة', 'Decor & lighting'],
      ['garden', 'حديقة وخارجي', 'Garden & outdoor'],
    ],
  },
  {
    slug: 'fashion', nameAr: 'أزياء', nameEn: 'Fashion', icon: 'shirt',
    attributes: [text('size', 'المقاس', 'Size'), text('brand', 'الماركة', 'Brand')],
    children: [
      ['women-fashion', 'نسائي', 'Women'],
      ['men-fashion', 'رجالي', 'Men'],
      ['shoes-bags', 'أحذية وشنط', 'Shoes & bags'],
      ['watches-jewelry', 'ساعات ومجوهرات', 'Watches & jewellery'],
    ],
  },
  {
    slug: 'kids', nameAr: 'أطفال وألعاب', nameEn: 'Kids & toys', icon: 'toy',
    children: [
      ['kids-clothing', 'ملابس أطفال', "Kids' clothing"],
      ['toys', 'ألعاب', 'Toys'],
      ['baby-gear', 'مستلزمات الأطفال', 'Baby gear'],
    ],
  },
  {
    slug: 'beauty', nameAr: 'جمال وعناية', nameEn: 'Beauty & care', icon: 'sparkle',
    children: [
      ['perfumes', 'عطور', 'Perfumes'],
      ['makeup', 'مكياج', 'Makeup'],
      ['personal-care', 'عناية شخصية', 'Personal care'],
    ],
  },
  {
    slug: 'sports', nameAr: 'رياضة وهوايات', nameEn: 'Sports & hobbies', icon: 'ball',
    children: [
      ['fitness', 'أجهزة رياضية', 'Fitness equipment'],
      ['bicycles', 'دراجات هوائية', 'Bicycles'],
      ['camping', 'رحلات وتخييم', 'Camping & outdoors'],
      ['books', 'كتب', 'Books'],
      ['musical-instruments', 'آلات موسيقية', 'Musical instruments'],
    ],
  },
  {
    slug: 'tools-equipment', nameAr: 'معدات وأدوات', nameEn: 'Tools & equipment', icon: 'wrench',
    children: [
      ['hand-power-tools', 'عدد وأدوات', 'Hand & power tools'],
      ['business-equipment', 'معدات محلات ومصانع', 'Business & industrial'],
      ['building-materials', 'مواد بناء', 'Building materials'],
    ],
  },
  {
    slug: 'pets', nameAr: 'حيوانات ومستلزماتها', nameEn: 'Pets & supplies', icon: 'paw',
    children: [
      ['pet-animals', 'حيوانات أليفة', 'Pets'],
      ['pet-supplies', 'مستلزمات', 'Supplies'],
    ],
  },
  { slug: 'other', nameAr: 'أخرى', nameEn: 'Other', icon: 'box' },
];

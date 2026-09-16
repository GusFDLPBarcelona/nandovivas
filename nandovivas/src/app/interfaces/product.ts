export interface ProductSize {
  label: string;
  stock: number;
}

export interface ProductColor {
  name: string;
  hex?: string;
  image: string;
  sizes?: ProductSize[];
  stock?: number;
}

export interface Product {
  id?: string;
  slug?: string;
  name: string;
  description: string;
  details?: string;          // detalles técnicos: se muestran bajo el encabezado "Details:" que pone la app
  price: number;
  category: string;
  image: string;
  images?: string[];
  hasSizes: boolean;
  hasColors: boolean;
  colors?: ProductColor[];
  sizes?: ProductSize[];
  stock?: number;
  active: boolean;
  order?: number;
  altText?: string;
  shortDescription?: string;
  stockType?: 'unique' | 'restockable';
  outOfStock?: boolean;
}

export interface CartItem {
  productId: string;
  name: string;
  price: number;
  image: string;
  size?: string;
  color?: string;
  quantity: number;
  maxStock: number;
}

export interface ShopSettings {
  categories: string[];
}

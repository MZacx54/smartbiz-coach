import React, { useState, useEffect } from 'react';
import { useParams, Link } from 'react-router-dom';
import { MessageCircle, ShoppingBag, ShieldCheck, Globe, ArrowRight, Star, Heart, MapPin, Phone, Clock, ShoppingCart, Plus, Minus, X, Check } from 'lucide-react';
import { motion, AnimatePresence } from 'framer-motion';
import { BrandIdentity } from '../types';
import api from '../services/api';
import { toast } from 'react-hot-toast';
import { mapDbToBrand } from '../services/brandService';
import { openPaystackCheckout } from '../services/paystackService';
import SEO from './SEO';
import { QrCode } from 'lucide-react';
import { commerceService } from '../services/commerceService';
import { NIGERIAN_STATES } from '../config/nigeriaStates';

// Inline SVG replacements for brand icons
const InstagramIcon: React.FC<{ className?: string }> = ({ className }) => (
  <svg className={className} xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
    <rect x="2" y="2" width="20" height="20" rx="5" ry="5"/><circle cx="12" cy="12" r="4"/><circle cx="17.5" cy="6.5" r="0.5" fill="currentColor"/>
  </svg>
);

const TwitterIcon: React.FC<{ className?: string }> = ({ className }) => (
  <svg className={className} xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="currentColor">
    <path d="M18.244 2.25h3.308l-7.227 8.26 8.502 11.24H16.17l-4.714-6.231-5.401 6.231H2.744l7.73-8.835L1.254 2.25H8.08l4.253 5.622zm-1.161 17.52h1.833L7.084 4.126H5.117z"/>
  </svg>
);

// Sanitize Nigerian phone numbers into clean international wa.me format (234...)
const sanitizeWhatsAppNumber = (raw?: string): string => {
  if (!raw) return '';
  const clean = String(raw).replace(/\D/g, '');
  if (clean.startsWith('0') && clean.length === 11) {
    return '234' + clean.slice(1);
  } else if (clean.length === 10) {
    return '234' + clean;
  }
  if (clean === '2348000000000' || clean.length < 10) {
    return '';
  }
  return clean;
};

const PublicStorefront: React.FC = () => {
  const isTractionMode = false;

  const { slug } = useParams<{ slug: string }>();
  const [brand, setBrand] = useState<BrandIdentity | null>(null);
  const [products, setProducts] = useState<any[]>([]);
  const [relatedProducts, setRelatedProducts] = useState<any[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  // Search & Filter State
  const [searchQuery, setSearchQuery] = useState('');
  const [selectedCategory, setSelectedCategory] = useState('ALL');

  // Cart & Checkout State
  const [cart, setCart] = useState<{ product: any; quantity: number }[]>([]);
  const [showCartModal, setShowCartModal] = useState(false);
  const [selectedVideoProduct, setSelectedVideoProduct] = useState<any | null>(null);
  const [paymentConfirmation, setPaymentConfirmation] = useState<{
    reference: string;
    total: number;
    waDispatch?: any;
  } | null>(null);
  const [deliveryFee, setDeliveryFee] = useState(0);
  const [checkoutForm, setCheckoutForm] = useState({
    name: '',
    email: '',
    phone: '',
    state: 'Lagos',
    address: '',
    notes: ''
  });
  const [isPlacingOrder, setIsPlacingOrder] = useState(false);
  const [selectedDetailProduct, setSelectedDetailProduct] = useState<any | null>(null);
  const [showQrModal, setShowQrModal] = useState(false);
  const [showStoreEditModal, setShowStoreEditModal] = useState(false);
  const [isSavingStoreProfile, setIsSavingStoreProfile] = useState(false);
  const [editStoreForm, setEditStoreForm] = useState({
    businessName: '',
    tagline: '',
    socialBio: '',
    phone: '',
    email: '',
    location: '',
    monFri: '8:00 AM - 6:00 PM',
    saturday: '9:00 AM - 4:00 PM',
    sunday: 'Closed'
  });

  const openStoreEditModal = () => {
    if (brand) {
      setEditStoreForm({
        businessName: brand.businessName || '',
        tagline: brand.taglines?.[0] || '',
        socialBio: brand.socialBio || '',
        phone: brand.phone || brand.whatsapp || '',
        email: brand.email || '',
        location: brand.location || '',
        monFri: brand.openingHours?.monFri || '8:00 AM - 6:00 PM',
        saturday: brand.openingHours?.saturday || '9:00 AM - 4:00 PM',
        sunday: brand.openingHours?.sunday || 'Closed'
      });
    }
    setShowStoreEditModal(true);
  };

  const handleSaveStoreProfile = async (e: React.FormEvent) => {
    e.preventDefault();
    setIsSavingStoreProfile(true);
    try {
      const updatedOpeningHours = {
        monFri: editStoreForm.monFri,
        saturday: editStoreForm.saturday,
        sunday: editStoreForm.sunday
      };

      // 1. Update Brand Identity
      if (brand && brand.id) {
        await api.put(`/api/brand/${brand.id}/`, {
          business_name: editStoreForm.businessName,
          social_bio: editStoreForm.socialBio,
          taglines: [editStoreForm.tagline],
          opening_hours: updatedOpeningHours
        });
      }

      // 2. Update User Profile
      await api.patch('/api/users/profile/', {
        business_name: editStoreForm.businessName,
        phone: editStoreForm.phone,
        location: editStoreForm.location
      });

      // Update local state
      setBrand(prev => prev ? {
        ...prev,
        businessName: editStoreForm.businessName,
        socialBio: editStoreForm.socialBio,
        phone: editStoreForm.phone,
        email: editStoreForm.email,
        location: editStoreForm.location,
        taglines: [editStoreForm.tagline],
        openingHours: updatedOpeningHours
      } : prev);

      toast.success("Storefront profile & opening hours updated!");
      setShowStoreEditModal(false);
    } catch (err) {
      console.error("Save store profile error", err);
      toast.error("Failed to update store profile");
    } finally {
      setIsSavingStoreProfile(false);
    }
  };

  useEffect(() => {
    const fetchData = async () => {
      try {
        let brandData, productsData;
        
        if (slug) {
          const [brandRes, productsRes] = await Promise.all([
            api.get(`/api/brand/u/${slug}/`),
            api.get(`/api/marketplace/products/u/${slug}/`)
          ]);
          brandData = mapDbToBrand(brandRes.data);
          productsData = productsRes.data;
        } else {
          // Preview mode for currently logged-in user
          const [brandRes, productsRes] = await Promise.all([
            api.get('/api/brand/', { timeout: 12000 }),
            api.get('/api/marketplace/products/', { timeout: 12000 })
          ]);
          const rawBrand = Array.isArray(brandRes.data) ? brandRes.data[0] : brandRes.data;
          brandData = mapDbToBrand(rawBrand);
          productsData = productsRes.data;
        }

        const mockBrand: BrandIdentity = {
          businessName: 'SmartBiz Coach Solutions Ltd',
          niche: 'Consulting',
          vibe: 'Corporate',
          socialBio: 'We provide premium business consultation, logistics dispatch scheduling, and wholesale fabric sourcing for SMEs across Nigeria.',
          colors: { primary: '#0f766e', secondary: '#1e293b', accent: '#f59e0b' },
          fonts: { primary: 'Inter', secondary: 'Inter' },
          logoUrl: 'https://images.unsplash.com/photo-1542291026-7eec264c27ff',
          whatsapp: '08123456789',
          phone: '08123456789',
          email: 'admin@smartbizcoach.com.ng',
          location: 'Block 10, Yaba Industrial Estate, Lagos',
          taglines: ['Empowering Nigerian Businesses with Audited Technology'],
          tin: 'TIN-9284102-001',
          cacNumber: 'RC-1849204',
          brandVoice: 'Professional',
          targetAudience: 'SMEs',
          logoPrompt: 'Professional consulting logo',
          whatsappGreeting: 'Hi there!',
          elevatorPitch: 'Elevator pitch',
          trustBadgeText: '',
          policies: {
            payment: 'We accept Paystack secure online cards, bank transfers, and mobile money.',
            delivery: 'Nationwide dispatch shipping via GIG Logistics or pickup at our Yaba office.',
            refund: 'No refunds on services; 7-day returns on physical fabrics.'
          },
          whatsappContent: {
            stickerIdeas: [],
            statusTemplates: [],
            quickReplies: [],
            broadcastMessages: []
          },
          packaging: {
            thankYouNote: 'Thank you for supporting our business!',
            unboxingTip: 'Unbox with care.'
          }
        };

        const defaultUserBrand: BrandIdentity = {
          businessName: (typeof window !== 'undefined' ? JSON.parse(localStorage.getItem('sb_user') || '{}')?.businessName : '') || 'My Storefront',
          niche: 'Commerce & Services',
          vibe: 'Modern',
          socialBio: 'Welcome to our online storefront! Browse our active listings below or reach out directly via WhatsApp.',
          colors: { primary: '#0f766e', secondary: '#1e293b', accent: '#f59e0b' },
          fonts: { primary: 'Inter', secondary: 'Inter' },
          logoUrl: '',
          whatsapp: '',
          phone: '',
          email: '',
          location: '',
          taglines: ['Trusted quality products & services.'],
          tin: '',
          cacNumber: '',
          brandVoice: 'Professional',
          targetAudience: 'Customers',
          logoPrompt: '',
          whatsappGreeting: 'Hello! Welcome to our store.',
          elevatorPitch: '',
          trustBadgeText: '',
          policies: {
            payment: 'Secure payments supported via Paystack or direct transfer.',
            delivery: 'Nationwide delivery dispatch available.',
            refund: 'Contact merchant directly for exchange policies.'
          },
          whatsappContent: { stickerIdeas: [], statusTemplates: [], quickReplies: [], broadcastMessages: [] },
          packaging: { thankYouNote: 'Thank you for your order!', unboxingTip: 'Enjoy your purchase!' }
        };

        const finalBrand = brandData || (isTractionMode ? mockBrand : (!slug ? defaultUserBrand : null));
        const finalProducts = Array.isArray(productsData) && productsData.length > 0 
          ? productsData 
          : (isTractionMode ? [
              { id: 101, name: "Premium Ankara Textile - 6 Yards", price: "12500.00", product_type: "PHYSICAL", description: "Premium cotton African print fabric, suitable for all types of traditional outfits.", image_url: "https://images.unsplash.com/photo-1542291026-7eec264c27ff", stock_count: 240 },
              { id: 102, name: "Logistics Dispatch Delivery Run", price: "3500.00", product_type: "SERVICE", description: "Intra-city dispatch logistics delivery within Lagos mainland.", image_url: "", stock_count: 150 },
              { id: 103, name: "Warehouse Storage Unit - 100sqm", price: "250000.00", product_type: "B2B", description: "Secure, dry, and easily accessible warehouse storage unit located in Ikeja.", image_url: "", stock_count: 3 }
            ] : []);

        if (!finalBrand) {
          setError('Store not found or moved.');
        } else {
          setBrand(finalBrand);
          setProducts(finalProducts);
        }
      } catch (err) {
        console.error('Fetch error:', err);
        setError('Store not found or moved.');
      } finally {
        setIsLoading(false);
      }
    };
    fetchData();
  }, [slug, isTractionMode]);

  useEffect(() => {
    const fetchRelated = async () => {
      try {
        const res = await api.get('/api/marketplace/products/related/', {
          params: {
            category: products?.[0]?.category || '',
            exclude_brand_id: brand?.id || ''
          }
        });
        setRelatedProducts(res.data || []);
      } catch (err) {
        console.error("Failed to load ecosystem related products", err);
      }
    };
    if (brand) fetchRelated();
  }, [brand, products]);

  const availableCategories = React.useMemo(() => {
    const cats = new Set<string>();
    (products || []).forEach(p => {
      if (p?.category && typeof p.category === 'string' && p.category.trim()) {
        cats.add(p.category.trim());
      }
    });
    return Array.from(cats);
  }, [products]);

  const filteredProducts = React.useMemo(() => {
    return (products || []).filter(p => {
      if (!p) return false;
      if (selectedCategory !== 'ALL' && p.category !== selectedCategory) {
        return false;
      }
      if (searchQuery.trim()) {
        const q = searchQuery.toLowerCase();
        const matchName = p.name?.toLowerCase().includes(q);
        const matchDesc = p.description?.toLowerCase().includes(q);
        const matchCat = p.category?.toLowerCase().includes(q);
        if (!matchName && !matchDesc && !matchCat) return false;
      }
      return true;
    });
  }, [products, selectedCategory, searchQuery]);

  useEffect(() => {
    if (cart.length === 0 || !checkoutForm.state) {
      setDeliveryFee(0);
      return;
    }
    const ids = cart.map((i) => Number(i.product?.id)).filter((n) => Number.isFinite(n) && n > 0);
    if (ids.length === 0) return;
    commerceService.deliveryQuote(ids, checkoutForm.state)
      .then((q) => setDeliveryFee(q.total_fee || 0))
      .catch(() => setDeliveryFee(0));
  }, [cart, checkoutForm.state]);

  if (isLoading) {
    return (
      <div className="min-h-screen bg-slate-50 flex flex-col items-center justify-center gap-3 p-6">
        <div className="w-12 h-12 border-4 border-indigo-600 border-t-transparent rounded-full animate-spin"></div>
        <p className="text-xs font-semibold text-slate-500">Loading storefront preview...</p>
      </div>
    );
  }

  if (error || !brand) {
    return (
      <div className="min-h-screen bg-slate-50 flex flex-col items-center justify-center p-6 text-center">
        <h1 className="text-4xl font-black text-slate-800 mb-4">404</h1>
        <p className="text-slate-500 mb-8 max-w-md">{error}</p>
        <Link to="/" className="bg-indigo-600 text-white px-8 py-3 rounded-2xl font-bold shadow-lg">
          Back to SmartBiz
        </Link>
      </div>
    );
  }

  const primaryColor = brand.colors?.primary || '#4f46e5';
  const accentColor = brand.colors?.accent || '#f59e0b';
  const headingFont = brand.fonts?.primary || 'Inter';

  const getLogoUrl = () => {
    if (brand.logoUrl) return brand.logoUrl;
    const firstLetter = (brand.businessName || '?').charAt(0).toUpperCase();
    const primaryC = brand.colors?.primary || '#10b981';
    const secondaryC = brand.colors?.secondary || '#0f766e';
    const accentC = brand.colors?.accent || '#f59e0b';
    const svg = `
      <svg width="200" height="200" viewBox="0 0 200 200" xmlns="http://www.w3.org/2000/svg">
        <defs>
          <linearGradient id="logo-grad" x1="0%" y1="0%" x2="100%" y2="100%">
            <stop offset="0%" stop-color="${primaryC}" stop-opacity="1" />
            <stop offset="100%" stop-color="${secondaryC}" stop-opacity="1" />
          </linearGradient>
        </defs>
        <circle cx="100" cy="100" r="85" fill="url(#logo-grad)" />
        <circle cx="100" cy="100" r="72" fill="none" stroke="${accentC}" stroke-width="4" stroke-dasharray="8 6" opacity="0.8" />
        <text x="50%" y="54%" font-family="'Montserrat', 'Outfit', sans-serif" font-weight="900" font-size="76" fill="#ffffff" text-anchor="middle" dominant-baseline="middle">${firstLetter}</text>
      </svg>
    `;
    const base64 = btoa(unescape(encodeURIComponent(svg)));
    return `data:image/svg+xml;base64,${base64}`;
  };

  const getNicheImage = (niche: string) => {
    const n = (niche || '').toLowerCase();
    if (n.includes('food') || n.includes('catering') || n.includes('restaurant') || n.includes('mama put')) {
      return 'https://images.unsplash.com/photo-1504674900247-0877df9cc836?auto=format&fit=crop&w=800&q=80';
    }
    if (n.includes('fashion') || n.includes('tailor') || n.includes('boutique') || n.includes('clothing')) {
      return 'https://images.unsplash.com/photo-1490481651871-ab68de25d43d?auto=format&fit=crop&w=800&q=80';
    }
    if (n.includes('beauty') || n.includes('skincare') || n.includes('cosmetic') || n.includes('salon')) {
      return 'https://images.unsplash.com/photo-1522335789203-aabd1fc54bc9?auto=format&fit=crop&w=800&q=80';
    }
    if (n.includes('barber') || n.includes('hair')) {
      return 'https://images.unsplash.com/photo-1503951914875-452162b0f3f1?auto=format&fit=crop&w=800&q=80';
    }
    if (n.includes('laundry') || n.includes('dryclean')) {
      return 'https://images.unsplash.com/photo-1545173168-9f1947e80154?auto=format&fit=crop&w=800&q=80';
    }
    if (n.includes('tech') || n.includes('computer') || n.includes('repair') || n.includes('phone')) {
      return 'https://images.unsplash.com/photo-1531297484001-80022131f5a1?auto=format&fit=crop&w=800&q=80';
    }
    if (n.includes('agriculture') || n.includes('farm') || n.includes('poultry')) {
      return 'https://images.unsplash.com/photo-1500937386664-56d1dfef3854?auto=format&fit=crop&w=800&q=80';
    }
    if (n.includes('carpenter') || n.includes('wood') || n.includes('furniture')) {
      return 'https://images.unsplash.com/photo-1533090161767-e6ffed986c88?auto=format&fit=crop&w=800&q=80';
    }
    return 'https://images.unsplash.com/photo-1486406146926-c627a92ad1ab?auto=format&fit=crop&w=800&q=80';
  };

  // Cart actions (respecting physical stock availability & synced with sb_cart)
  const isProductOutOfStock = (p: any) =>
    (p?.product_type || 'PHYSICAL').toUpperCase() === 'PHYSICAL' && Number(p?.stock_count ?? 1) <= 0;

  const syncGlobalCart = (nextCart: { product: any; quantity: number }[]) => {
    try {
      const normalized = nextCart.map((c) => ({
        id: String(c.product.id),
        productId: String(c.product.id),
        title: c.product.name,
        price: parseFloat(c.product.price) || 0,
        image: c.product.image_url || '',
        quantity: c.quantity,
        vendorId: String(brand?.id || slug || c.product.brand || c.product.id),
        vendorName: brand?.businessName || c.product.brand_name || 'Verified Merchant',
        whatsapp: brand?.whatsapp || brand?.phone || c.product.whatsapp_number || '',
        paystack_subaccount_code: brand?.paystack_subaccount_code || c.product.paystack_subaccount_code || '',
        location: brand?.location || c.product.location || '',
      }));
      localStorage.setItem('sb_cart', JSON.stringify(normalized));
      window.dispatchEvent(new Event('smartbiz_cart_updated'));
    } catch {
      // ignore storage errors
    }
  };

  const addToCart = (product: any) => {
    if (isProductOutOfStock(product)) {
      toast.error(`${product.name} is currently out of stock.`);
      return;
    }
    const maxQty = (product?.product_type || 'PHYSICAL').toUpperCase() === 'PHYSICAL'
      ? Math.max(0, Number(product?.stock_count ?? 1))
      : 999;
    const existing = cart.find(item => item.product.id === product.id);
    if (existing && existing.quantity >= maxQty) {
      toast.error(`Only ${maxQty} unit(s) available in stock.`);
      return;
    }
    const nextCart = existing
      ? cart.map(item => item.product.id === product.id ? { ...item, quantity: Math.min(maxQty, item.quantity + 1) } : item)
      : [...cart, { product, quantity: 1 }];
    setCart(nextCart);
    syncGlobalCart(nextCart);
    toast.success(`${product.name} added to cart!`);
  };

  const updateCartQty = (productId: number, qty: number) => {
    const nextCart = qty <= 0
      ? cart.filter(item => item.product.id !== productId)
      : cart.map(item => {
          if (item.product.id !== productId) return item;
          const maxQty = (item.product?.product_type || 'PHYSICAL').toUpperCase() === 'PHYSICAL'
            ? Math.max(1, Number(item.product?.stock_count ?? 1))
            : 999;
          return { ...item, quantity: Math.min(maxQty, qty) };
        });
    setCart(nextCart);
    syncGlobalCart(nextCart);
  };

  const getCartTotal = () => {
    return cart.reduce((acc, item) => acc + ((parseFloat(item.product?.price) || 0) * item.quantity), 0);
  };



  const handleCheckoutSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!checkoutForm.name || !checkoutForm.phone || !checkoutForm.address) {
      toast.error('Please fill in all required fields');
      return;
    }

    setIsPlacingOrder(true);
    const cartTotal = getCartTotal();

    // 1. Log order leads in backend non-blockingly
    const leadPromises = cart.map(item =>
      api.post('/api/marketplace/leads/', {
        product: item.product.id,
        customer_name: checkoutForm.name,
        customer_contact: checkoutForm.phone,
        message: `Direct Checkout Order:\nQty: ${item.quantity}\nAddress: ${checkoutForm.address}\nNotes: ${checkoutForm.notes}`,
        lead_type: 'ORDER',
        quoted_price: (parseFloat(item.product.price) * item.quantity).toFixed(2)
      }).catch(err => console.warn('Order lead notice:', err))
    );
    Promise.allSettled(leadPromises);

    // 2. Open WhatsApp prefilled message using clean ASCII formatting
    const itemsText = cart.map(item => `- ${item.product.name} x${item.quantity} - ₦${(parseFloat(item.product.price) * item.quantity).toLocaleString()}`).join('\n');
    const orderText = `Hi ${brand.businessName || 'Seller'}, I would like to place an order:\n\n${itemsText}\n\n*Total:* ₦${cartTotal.toLocaleString()}\n\n*Customer Details:*\n- Name: ${checkoutForm.name}\n- Phone: ${checkoutForm.phone}\n- Address: ${checkoutForm.address}${checkoutForm.notes ? `\n- Notes: ${checkoutForm.notes}` : ''}`;

    const rawWa = brand.whatsapp || brand.phone || products[0]?.whatsapp_number || (brand as any).user_phone || (brand as any).vendor_phone || '';
    const cleanWa = sanitizeWhatsAppNumber(rawWa);
    if (!cleanWa) {
      toast('Merchant direct phone not listed. Opening WhatsApp contact picker...', { icon: 'ℹ️' });
    }
    const waUrl = cleanWa
      ? `https://wa.me/${cleanWa}?text=${encodeURIComponent(orderText)}`
      : `https://wa.me/?text=${encodeURIComponent(orderText)}`;

    setIsPlacingOrder(false);
    setShowCartModal(false);
    setCart([]);
    toast.success('Order recorded! Redirecting to WhatsApp...', { icon: '💬' });

    const win = window.open(waUrl, '_blank', 'noopener,noreferrer');
    if (!win || win.closed || typeof win.closed === 'undefined') {
      window.location.href = waUrl;
    }
  };

  const handlePaystackOnlineCheckout = async () => {
    if (!checkoutForm.name || !checkoutForm.phone || !checkoutForm.address) {
      toast.error('Please fill in all required fields (Name, Phone, Address)');
      return;
    }

    const cartTotal = getCartTotal();
    const grandTotal = cartTotal + deliveryFee;
    const rawSubaccount = (products[0]?.paystack_subaccount_code || brand?.paystack_subaccount_code || (brand as any)?.subaccount_code || "").trim();

    try {
      toast.loading('Opening secure Paystack checkout...');
      await openPaystackCheckout({
        email: checkoutForm.email.trim() || undefined,
        amount: grandTotal,
        customerName: checkoutForm.name,
        customerPhone: checkoutForm.phone,
        customerAddress: `${checkoutForm.address}, ${checkoutForm.state}`,
        orderNotes: checkoutForm.notes,
        subaccountCode: rawSubaccount,
        metadata: { purpose: 'STOREFRONT_ORDER', delivery_state: checkoutForm.state },
        onSuccess: async (res) => {
          toast.dismiss();
          toast.loading("Verifying order with store server...", { id: 'storefront-verify' });

          let dispatchData = null;
          try {
            const orderRes = await api.post('/api/marketplace/orders/create/', {
              items: cart.map(i => ({ productId: i.product.id, price: i.product.price, quantity: i.quantity })),
              payment_method: 'PAYSTACK',
              reference: res.reference,
              total_amount: grandTotal,
              customer_name: checkoutForm.name,
              customer_phone: checkoutForm.phone,
              customer_email: checkoutForm.email.trim(),
              customer_address: checkoutForm.address,
              delivery_state: checkoutForm.state,
              notes: checkoutForm.notes
            });
            dispatchData = orderRes.data?.whatsapp_dispatch || null;
            toast.dismiss('storefront-verify');
            toast.success("Payment verified! Ref: " + res.reference);
            setShowCartModal(false);
            setCart([]);
            localStorage.removeItem('sb_cart');
            window.dispatchEvent(new Event('smartbiz_cart_updated'));
            setPaymentConfirmation({
              reference: res.reference,
              total: grandTotal,
              waDispatch: dispatchData
            });
          } catch (err: any) {
            toast.dismiss('storefront-verify');
            const msg = err?.response?.data?.error || 'Could not record order on server.';
            toast.error(`Payment Ref ${res.reference} captured, but server returned: ${msg}. Contact store with reference ${res.reference}.`, { duration: 9000 });
          }
        },
        onClose: () => {
          toast.dismiss();
          toast("Payment window closed.");
        }
      });
    } catch (err: any) {
      toast.dismiss();
      console.warn("Paystack checkout notice:", err);
      toast.error(err?.message || "Could not launch Paystack right now. Please try WhatsApp checkout below.");
    }
  };

  return (
    <div className="min-h-screen bg-slate-50/50 font-sans text-slate-900 pb-20 selection:bg-indigo-100 relative">
      <SEO 
        title={brand?.businessName ? `${brand.businessName} | Official Store` : 'Official Storefront | SmartBiz'}
        description={brand?.taglines?.[0] || brand?.socialBio || `Shop verified products directly from ${brand?.businessName || 'this store'}. Instant checkout and direct delivery.`}
        image={brand?.logoUrl || undefined}
        url={typeof window !== 'undefined' ? window.location.href : undefined}
      />
      {/* Brand cover Banner */}
      <div 
        className="w-full h-48 md:h-64 relative overflow-hidden bg-cover bg-center shadow-inner"
        style={{ 
          backgroundColor: primaryColor,
          backgroundImage: `linear-gradient(rgba(0, 0, 0, 0.45), rgba(0, 0, 0, 0.45)), url(${getNicheImage(brand?.niche)})`
        }}
      >
        <div className="absolute inset-0 bg-gradient-to-t from-slate-900/60 to-transparent"></div>
      </div>

      {/* Profile Header */}
      <header className="relative -mt-20 px-6 pb-8 border-b border-slate-100 bg-white shadow-sm rounded-t-[32px] max-w-4xl mx-auto z-10">
        <div className="flex flex-col items-center text-center space-y-6">
          {/* Logo container */}
          <motion.div 
            initial={{ scale: 0.8, opacity: 0 }}
            animate={{ scale: 1, opacity: 1 }}
            className="w-28 h-28 rounded-[36px] shadow-2xl p-1 bg-white border-4 overflow-hidden -mt-14"
            style={{ borderColor: primaryColor }}
          >
            <img src={getLogoUrl()} alt={brand.businessName || 'Business'} className="w-full h-full object-contain rounded-[32px] bg-white" />
          </motion.div>

          <div className="space-y-3">
            <h1 className="text-3xl font-black tracking-tight" style={{ fontFamily: headingFont }}>
              {brand.businessName}
            </h1>
            {brand.taglines && brand.taglines.length > 0 && (
              <p className="text-sm font-semibold text-slate-400 uppercase tracking-wider">{brand.taglines[0]}</p>
            )}
            <p className="text-sm text-slate-500 max-w-xl mx-auto leading-relaxed">
              {brand.socialBio}
            </p>
          </div>

          {/* Verification Trust Badges */}
          <div className="flex flex-wrap justify-center gap-2">
             {brand.cacNumber && (
               <span className="bg-slate-100 px-3 py-1 rounded-full text-[10px] font-black text-indigo-700 border border-indigo-150 flex items-center gap-1.5 uppercase tracking-wider">
                 <ShieldCheck className="w-3.5 h-3.5 text-indigo-600" /> CAC: {brand.cacNumber}
               </span>
             )}
             {brand.tin && (
               <span className="bg-slate-100 px-3 py-1 rounded-full text-[10px] font-black text-slate-650 border border-slate-200 flex items-center gap-1.5 uppercase tracking-wider">
                 TIN: {brand.tin}
               </span>
             )}
             {((brand as any)?.is_verified || (brand as any)?.is_vendor_verified || Boolean(brand.cacNumber)) ? (
               <span className="bg-emerald-50 px-3 py-1 rounded-full text-[10px] font-black text-emerald-700 border border-emerald-150 flex items-center gap-1.5 uppercase tracking-wider">
                 <Check className="w-3.5 h-3.5 text-emerald-600" /> SmartBiz Verified
               </span>
             ) : (
               <span className="bg-slate-100 px-3 py-1 rounded-full text-[10px] font-bold text-slate-650 border border-slate-200 flex items-center gap-1.5 uppercase tracking-wider">
                 <ShieldCheck className="w-3.5 h-3.5 text-slate-500" /> Merchant Storefront
               </span>
             )}
             <Link
               to="/market"
               className="bg-indigo-50 hover:bg-indigo-100 px-3 py-1 rounded-full text-[10px] font-black text-indigo-700 border border-indigo-200 flex items-center gap-1.5 uppercase tracking-wider transition-colors"
             >
               <Globe className="w-3.5 h-3.5 text-indigo-600" /> 🇳🇬 Market Square Hub ➔
             </Link>
             <button
               type="button"
               onClick={() => {
                 const derivedSlug = brand?.name
                   ? brand.name.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '')
                   : '';
                 const storeSlug = slug || (brand as any)?.slug || (brand as any)?.store_slug || derivedSlug;
                 if (!storeSlug) {
                   toast.error('Please set your business name in Settings to generate your store link.');
                   return;
                 }
                 const url = `${window.location.origin}/u/${storeSlug}`;
                 navigator.clipboard?.writeText(url);
                 toast.success(`Store link copied: ${url}`);
               }}
               className="bg-slate-900 hover:bg-slate-800 text-white px-3 py-1 rounded-full text-[10px] font-black uppercase tracking-wider cursor-pointer"
             >
               🔗 Copy Store Link
             </button>
          </div>
        </div>
      </header>

      {/* Main Content */}
      <main className="max-w-4xl mx-auto px-6 mt-8 grid grid-cols-1 md:grid-cols-3 gap-8">
        
        {/* Left Sidebar: Business info cards */}
        <div className="md:col-span-1 space-y-6">
          {/* Operations Hours */}
          <div className="bg-white p-6 rounded-3xl border border-slate-100 shadow-sm space-y-4 relative group">
            <div className="flex justify-between items-center">
              <h3 className="text-xs font-black text-slate-400 uppercase tracking-widest flex items-center gap-2">
                <Clock className="w-4 h-4 text-slate-455" /> Opening Hours
              </h3>
              {(!slug || isTractionMode) && (
                <button
                  onClick={() => openStoreEditModal()}
                  className="text-[10px] font-bold text-indigo-600 hover:underline cursor-pointer"
                >
                  Edit ✏️
                </button>
              )}
            </div>
            <div className="space-y-2 text-xs text-slate-600 font-medium">
              {brand?.openingHours?.monFri ? (
                <>
                  <div className="flex justify-between">
                    <span>Mon - Fri</span>
                    <span className="font-bold text-slate-800">{brand.openingHours.monFri}</span>
                  </div>
                  <div className="flex justify-between">
                    <span>Saturday</span>
                    <span className="font-bold text-slate-800">{brand.openingHours.saturday || 'Closed'}</span>
                  </div>
                  <div className="flex justify-between">
                    <span>Sunday</span>
                    <span className="font-semibold text-rose-500">{brand.openingHours.sunday || 'Closed'}</span>
                  </div>
                </>
              ) : (
                <p className="text-xs text-slate-400 italic">
                  Business hours not configured yet. Contact merchant for availability.
                </p>
              )}
            </div>
          </div>

          {/* Contact widget */}
          <div className="bg-white p-6 rounded-3xl border border-slate-100 shadow-sm space-y-4">
            <div className="flex justify-between items-center">
              <h3 className="text-xs font-black text-slate-400 uppercase tracking-widest flex items-center gap-2">
                <Phone className="w-4 h-4 text-slate-455" /> Contact Details
              </h3>
              {(!slug || isTractionMode) && (
                <button
                  onClick={() => openStoreEditModal()}
                  className="text-[10px] font-bold text-indigo-600 hover:underline cursor-pointer"
                >
                  Edit ✏️
                </button>
              )}
            </div>
            <div className="space-y-3 text-xs font-semibold text-slate-700">
              <div className="flex items-center gap-2">
                <span>📞</span>
                <span>{brand.phone || 'No phone listed'}</span>
              </div>
              <div className="flex items-center gap-2 min-w-0">
                <span className="shrink-0">✉️</span>
                <span className="break-all min-w-0">{brand.email || 'No email listed'}</span>
              </div>
              <div className="flex items-center gap-2">
                <span>📍</span>
                <span>{brand.location || 'No physical office'}</span>
              </div>
            </div>
            
            <a 
              href={`https://wa.me/${sanitizeWhatsAppNumber(brand.whatsapp || brand.phone || products[0]?.whatsapp_number || (brand as any).user_phone)}?text=${encodeURIComponent(`Hi ${brand.businessName || 'Seller'}, I saw your store on SmartBiz and I am interested in your services!`)}`}
              target="_blank"
              rel="noreferrer"
              className="flex items-center justify-center gap-2 w-full py-3 bg-emerald-500 hover:bg-emerald-600 text-white rounded-2xl text-xs font-black tracking-wide shadow-md transition-all active:scale-98"
            >
              <MessageCircle className="w-4 h-4" /> Message Merchant
            </a>
          </div>
        </div>

        {/* Right Main Panel: Product Catalog */}
        <div className="md:col-span-2 space-y-8">
          {!slug && (
            <div className="bg-amber-50 border border-amber-200 rounded-2xl p-3.5 flex items-center justify-between text-xs text-amber-900 shadow-sm">
              <span className="flex items-center gap-2">
                <span className="text-base">👁️</span>
                <span><strong>Merchant Preview Mode:</strong> Items labeled <strong className="text-amber-800">🔒 Private</strong> are hidden from public shoppers. Enable &quot;Publish to Web Storefront&quot; in Inventory to make them public.</span>
              </span>
            </div>
          )}

          {/* Search & Category Filter Controls */}
          {products.length > 0 && (
            <div className="bg-white p-4 rounded-3xl border border-slate-100 shadow-sm space-y-3">
              <div className="relative">
                <input
                  type="text"
                  placeholder="Search products, services, or catalog..."
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  className="w-full bg-slate-50 border border-slate-200 rounded-2xl pl-10 pr-4 py-2.5 text-xs font-semibold text-slate-800 placeholder-slate-400 focus:ring-2 focus:ring-indigo-500 outline-none"
                />
                <ShoppingBag className="w-4 h-4 text-slate-400 absolute left-3.5 top-3" />
                {searchQuery && (
                  <button
                    onClick={() => setSearchQuery('')}
                    className="absolute right-3 top-2.5 text-xs text-slate-400 hover:text-slate-600 cursor-pointer"
                  >
                    ✕
                  </button>
                )}
              </div>

              {availableCategories.length > 0 && (
                <div className="flex items-center gap-1.5 overflow-x-auto pb-1 text-xs">
                  <button
                    onClick={() => setSelectedCategory('ALL')}
                    className={`px-3 py-1.5 rounded-xl font-bold transition-all text-[11px] whitespace-nowrap cursor-pointer ${
                      selectedCategory === 'ALL'
                        ? 'bg-slate-900 text-white shadow-sm'
                        : 'bg-slate-100 text-slate-600 hover:bg-slate-200'
                    }`}
                  >
                    All Items ({products.length})
                  </button>
                  {availableCategories.map((cat) => (
                    <button
                      key={cat}
                      onClick={() => setSelectedCategory(cat)}
                      className={`px-3 py-1.5 rounded-xl font-bold transition-all text-[11px] whitespace-nowrap cursor-pointer ${
                        selectedCategory === cat
                          ? 'bg-slate-900 text-white shadow-sm'
                          : 'bg-slate-100 text-slate-600 hover:bg-slate-200'
                      }`}
                    >
                      {cat}
                    </button>
                  ))}
                </div>
              )}
            </div>
          )}

          {filteredProducts.length === 0 && products.length > 0 && (
            <div className="bg-white p-8 rounded-3xl border border-slate-100 text-center space-y-3 shadow-sm">
              <ShoppingBag className="w-10 h-10 text-slate-300 mx-auto" />
              <h4 className="text-xs font-bold text-slate-700">No items match your search &quot;{searchQuery}&quot;</h4>
              <p className="text-[11px] text-slate-400">Try searching for another keyword or clearing category filters.</p>
              <button
                onClick={() => { setSearchQuery(''); setSelectedCategory('ALL'); }}
                className="px-4 py-2 bg-indigo-50 text-indigo-600 rounded-xl text-xs font-bold hover:bg-indigo-100 transition-all cursor-pointer"
              >
                Clear Search & Filters
              </button>
            </div>
          )}

          {['PHYSICAL', 'SERVICE', 'PROPERTY', 'B2B'].map(type => {
            const typeProducts = filteredProducts.filter(p => ((p.product_type || 'PHYSICAL').toUpperCase()) === type);
            if (typeProducts.length === 0) return null;

            return (
              <section key={type} className="space-y-6">
                 <div className="flex justify-between items-end border-b border-slate-150 pb-3">
                    <div>
                      <h3 className="text-xl font-black text-slate-800" style={{ fontFamily: headingFont }}>
                        {type === 'PHYSICAL' && 'Our Collection'}
                        {type === 'SERVICE' && 'Professional Services'}
                        {type === 'PROPERTY' && 'Real Estate & Properties'}
                        {type === 'B2B' && 'Wholesale & B2B'}
                      </h3>
                      <p className="text-[10px] font-bold text-slate-400 uppercase tracking-widest mt-0.5">
                        {type === 'PHYSICAL' && 'Premium retail products'}
                        {type === 'SERVICE' && 'Expert solutions for you'}
                        {type === 'PROPERTY' && 'Discover your next space'}
                        {type === 'B2B' && 'Bulk deals and partnerships'}
                      </p>
                    </div>
                    <ShoppingBag className="w-5 h-5 text-slate-300" />
                 </div>

                 <div className="grid grid-cols-2 gap-3 sm:gap-6 animate-in fade-in">
                    {typeProducts.map((product) => (
                      <motion.div 
                        key={product.id}
                        whileHover={{ y: -4 }}
                        className="group bg-white rounded-3xl overflow-hidden border border-slate-100 flex flex-col transition-all shadow-sm hover:shadow-md"
                      >
                        <div 
                          onClick={() => setSelectedDetailProduct(product)}
                          className="aspect-[4/3] relative overflow-hidden bg-slate-50 cursor-pointer"
                        >
                          {product.image_url ? (
                            <img src={product.image_url} alt={product.name} loading="lazy" decoding="async" className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-500" />
                          ) : (
                            <div className="w-full h-full flex items-center justify-center">
                              <ShoppingBag className="w-12 h-12 text-slate-200" />
                            </div>
                          )}

                          {/* Video Preview Badge */}
                          {(product.video_url || product.video_data) && (
                            <button
                              onClick={(e) => {
                                e.stopPropagation();
                                setSelectedVideoProduct(product);
                              }}
                              className="absolute top-3 left-3 bg-gradient-to-r from-red-600 to-pink-600 text-white text-[9px] font-black px-2.5 py-1 rounded-full shadow-lg flex items-center gap-1 hover:scale-105 transition-all z-20 cursor-pointer"
                            >
                              <span>▶️ Watch Video</span>
                            </button>
                          )}

                          {/* Private Draft Indicator in Merchant Preview */}
                          {!slug && product.is_public === false && (
                            <span className="absolute top-3 right-3 bg-slate-900/90 text-amber-300 text-[9px] font-black px-2 py-0.5 rounded-full shadow-lg border border-amber-400/40 flex items-center gap-1 z-20">
                              🔒 Private Store
                            </span>
                          )}

                          <div className="absolute bottom-3 left-3 right-3 bg-white/95 backdrop-blur-md px-3 py-2 rounded-xl shadow-lg flex justify-between items-center z-10">
                            <span className="text-xs font-black text-slate-800">₦{parseFloat(product.price).toLocaleString()}</span>
                            {product.location && (
                              <span className="text-[8px] text-slate-400 font-bold uppercase tracking-tighter flex items-center gap-0.5">
                                <MapPin className="w-2 h-2" /> {product.location.slice(0, 15)}
                              </span>
                            )}
                          </div>
                        </div>
                        <div className="p-5 flex-1 flex flex-col justify-between">
                          <div 
                            onClick={() => setSelectedDetailProduct(product)}
                            className="space-y-1.5 mb-4 cursor-pointer"
                          >
                            <h4 className="font-bold text-sm text-slate-800 line-clamp-1 group-hover:text-indigo-600 transition-colors">{product.name}</h4>
                            <p className="text-[10px] text-slate-400 line-clamp-2 leading-normal">{product.description}</p>
                          </div>
                          
                          <div className="grid grid-cols-3 gap-2">
                            <button 
                              onClick={() => setSelectedDetailProduct(product)}
                              className="w-full bg-slate-100 hover:bg-slate-200 text-slate-800 text-[9px] font-black uppercase tracking-wider py-3 rounded-xl transition-all flex items-center justify-center gap-1 cursor-pointer"
                            >
                              <span>👁️ Details</span>
                            </button>
                            <button 
                              onClick={() => {
                                const storeSlug = slug || (brand as any)?.slug || '';
                                const itemUrl = storeSlug
                                  ? `${window.location.origin}/u/${storeSlug}/p/${product.id}`
                                  : `${window.location.origin}/market/p/${product.id}`;
                                navigator.clipboard?.writeText(itemUrl);
                                toast.success('Product link copied! Share it directly with buyers.');
                              }}
                              className="w-full bg-emerald-50 hover:bg-emerald-100 text-emerald-700 text-[9px] font-black uppercase tracking-wider py-3 rounded-xl transition-all flex items-center justify-center gap-1 cursor-pointer"
                              title="Copy Direct Product Link"
                            >
                              <span>🔗 Link</span>
                            </button>
                            <button 
                              disabled={isProductOutOfStock(product)}
                              onClick={() => addToCart(product)}
                              className="w-full bg-slate-900 hover:bg-indigo-600 disabled:bg-slate-200 disabled:text-slate-400 disabled:cursor-not-allowed text-white text-[9px] font-black uppercase tracking-wider py-3 rounded-xl transition-all flex items-center justify-center gap-1 cursor-pointer"
                            >
                              <ShoppingCart className="w-3 h-3" /> {isProductOutOfStock(product) ? 'Out of Stock' : '+ Cart'}
                            </button>
                          </div>
                        </div>
                      </motion.div>
                    ))}
                 </div>
              </section>
            );
          })}

          {products.length === 0 && (
            <div className="bg-white rounded-[40px] p-20 text-center space-y-6 border border-slate-100 shadow-sm">
               <ShoppingBag className="w-16 h-16 text-slate-200 mx-auto" />
               <div className="space-y-2">
                 <p className="text-lg font-black text-slate-850">No Listings Yet</p>
                 <p className="text-xs font-medium text-slate-450">This business catalog is currently empty. Check back later!</p>
               </div>
            </div>
          )}

          {/* Trust Policies */}
          <section className="bg-slate-900 rounded-[36px] p-8 text-white space-y-6 shadow-xl relative overflow-hidden">
             <div className="absolute top-0 right-0 w-32 h-32 bg-slate-800 rounded-full -mr-10 -mt-10 opacity-60"></div>
             <h3 className="font-black text-indigo-400 uppercase tracking-widest text-[10px]">Merchant Commitment</h3>
             <div className="grid grid-cols-1 sm:grid-cols-2 gap-8 relative z-10">
                <div className="space-y-1.5">
                  <p className="text-[10px] font-black text-slate-400 uppercase tracking-widest">Payment Security</p>
                  <p className="text-xs text-slate-350 leading-relaxed font-medium">{brand.policies?.payment || 'Payment options arranged directly with merchant upon order confirmation.'}</p>
                </div>
                <div className="space-y-1.5">
                  <p className="text-[10px] font-black text-slate-400 uppercase tracking-widest">Dispatch & Delivery</p>
                  <p className="text-xs text-slate-355 leading-relaxed font-medium">{brand.policies?.delivery || 'Delivery terms and schedule arranged directly with merchant.'}</p>
                </div>
             </div>
          </section>

          {/* Ecosystem Related Products Recommendation */}
          {relatedProducts.length > 0 && (
            <section className="space-y-6 pt-6 border-t border-slate-200/80">
              <div className="flex justify-between items-center">
                <div>
                  <h3 className="text-lg font-black text-slate-800 flex items-center gap-2">
                    <span>🔥</span> Explore More on SmartBiz Market Square
                  </h3>
                  <p className="text-xs text-slate-500 mt-0.5">Top verified items from other Nigerian MSMEs in the ecosystem</p>
                </div>
                <Link to="/market" className="text-xs font-bold text-indigo-650 hover:underline">
                  View All Market Square →
                </Link>
              </div>

              <div className="grid grid-cols-2 sm:grid-cols-3 gap-4">
                {relatedProducts.map(rel => (
                  <div key={rel.id} className="bg-white rounded-2xl p-3 border border-slate-200/80 shadow-xs hover:shadow-md transition-all flex flex-col justify-between group">
                    <div className="space-y-2">
                      <div className="aspect-square bg-slate-100 rounded-xl overflow-hidden relative">
                        {rel.image_url ? (
                          <img src={rel.image_url} alt={rel.name} className="w-full h-full object-cover group-hover:scale-105 transition-transform" />
                        ) : (
                          <div className="w-full h-full flex items-center justify-center text-slate-300 font-black text-xs uppercase">
                            SmartBiz
                          </div>
                        )}
                      </div>
                      <h5 className="font-bold text-xs text-slate-800 line-clamp-1 group-hover:text-indigo-600 transition-colors">
                        {rel.name}
                      </h5>
                    </div>

                    <div className="pt-2 flex items-center justify-between">
                      <span className="text-xs font-black text-emerald-600 font-mono">
                        ₦{Number(rel.price).toLocaleString()}
                      </span>
                      <button
                        onClick={() => addToCart(rel)}
                        className="bg-slate-900 hover:bg-indigo-600 text-white p-1.5 rounded-lg text-[10px] font-bold transition-colors cursor-pointer border-0"
                        title="Add to Cart"
                      >
                        + Cart
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            </section>
          )}

          {/* Powered by SmartBiz Coach Footer Banner */}
          <footer className="bg-slate-950 text-white rounded-3xl p-6 text-center space-y-3 border border-slate-800 mt-8">
            <p className="text-xs text-slate-400 font-medium">
              Are you a business owner in Nigeria? Launch your own 24/7 digital storefront with Paystack bank payouts today!
            </p>
            <a
              href={`/register${brand?.businessName ? `?ref=${encodeURIComponent(brand.businessName)}` : ''}`}
              target="_blank"
              rel="noreferrer"
              className="inline-flex items-center gap-2 bg-gradient-to-r from-emerald-500 to-teal-600 hover:from-emerald-400 hover:to-teal-500 text-white px-5 py-2.5 rounded-xl text-xs font-black uppercase tracking-wider transition-all shadow-md active:scale-95 text-decoration-none"
            >
              <span>⚡ Powered by SmartBiz Coach — Create Your Free Store</span>
            </a>
          </footer>
        </div>
      </main>

      {/* Floating Cart Button */}
      {cart.length > 0 && (
        <motion.button 
          onClick={() => setShowCartModal(true)}
          initial={{ scale: 0.8, opacity: 0 }}
          animate={{ scale: 1, opacity: 1 }}
          className="fixed bottom-24 right-6 bg-indigo-600 text-white p-4 rounded-full shadow-2xl flex items-center justify-center z-45 border-4 border-white"
        >
          <ShoppingCart className="w-6 h-6" />
          <span className="absolute -top-2 -right-2 bg-red-500 text-white text-[9px] w-5 h-5 rounded-full flex items-center justify-center font-black">
            {cart.length}
          </span>
        </motion.button>
      )}

      {/* Cart & Checkout Modal */}
      {showCartModal && (
        <div className="fixed inset-0 bg-black/55 flex items-center justify-center p-4 z-50 animate-fade-in no-print">
          <div className="bg-white rounded-3xl max-w-lg w-full max-h-[85vh] overflow-y-auto p-6 shadow-2xl space-y-6">
            <div className="flex justify-between items-center border-b border-slate-100 pb-3">
              <div>
                <h3 className="font-extrabold text-slate-900 font-heading text-lg">Checkout Cart</h3>
                <p className="text-[10px] text-slate-400">Review items & request payment link</p>
              </div>
              <button onClick={() => setShowCartModal(false)} className="p-2 hover:bg-slate-50 rounded-full">
                <X className="w-5 h-5 text-slate-400" />
              </button>
            </div>

            {/* Cart Items */}
            <div className="divide-y divide-slate-100 max-h-40 overflow-y-auto pr-2 space-y-3">
              {cart.map((item) => (
                <div key={item.product.id} className="flex justify-between items-center py-2">
                  <div className="max-w-[60%]">
                    <p className="text-xs font-bold text-slate-800 line-clamp-1">{item.product.name}</p>
                    <p className="text-[10px] text-slate-500 font-bold">₦{parseFloat(item.product.price).toLocaleString()} each</p>
                  </div>
                  <div className="flex items-center gap-2">
                    <button 
                      onClick={() => updateCartQty(item.product.id, item.quantity - 1)}
                      className="p-1 border border-slate-200 rounded-lg hover:bg-slate-50 text-slate-500"
                    >
                      <Minus className="w-3.5 h-3.5" />
                    </button>
                    <span className="text-xs font-bold text-slate-700 w-4 text-center">{item.quantity}</span>
                    <button 
                      onClick={() => updateCartQty(item.product.id, item.quantity + 1)}
                      className="p-1 border border-slate-200 rounded-lg hover:bg-slate-50 text-slate-500"
                    >
                      <Plus className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>
              ))}
            </div>

            {/* Total */}
            <div className="bg-slate-50 p-4 rounded-xl border border-slate-100 space-y-1">
              <div className="flex justify-between items-center text-xs text-slate-500">
                <span>Subtotal</span>
                <span className="font-bold text-slate-700">₦{getCartTotal().toLocaleString()}</span>
              </div>
              <div className="flex justify-between items-center text-xs text-slate-500">
                <span>Delivery ({checkoutForm.state})</span>
                <span className="font-bold text-emerald-700">{deliveryFee > 0 ? `₦${deliveryFee.toLocaleString()}` : 'Free / Waybill'}</span>
              </div>
              <div className="flex justify-between items-center pt-1.5 border-t border-slate-200">
                <span className="text-xs text-slate-700 font-bold">Total Order Cost</span>
                <span className="text-sm font-black text-indigo-650">₦{(getCartTotal() + deliveryFee).toLocaleString()}</span>
              </div>
            </div>

            {/* Checkout Form */}
            <form onSubmit={handleCheckoutSubmit} className="space-y-4">
              <h4 className="text-[10px] font-black text-slate-400 uppercase tracking-widest border-b border-slate-50 pb-2">Customer Profile</h4>
              
              <div className="grid grid-cols-2 gap-3">
                <div className="space-y-1">
                  <label className="text-[9px] font-bold text-slate-450 uppercase ml-1">Full Name *</label>
                  <input 
                    required
                    type="text"
                    className="w-full border border-slate-200 rounded-xl px-3 py-2.5 text-xs outline-none focus:border-indigo-500"
                    placeholder="e.g. Meshach"
                    value={checkoutForm.name}
                    onChange={(e) => setCheckoutForm({ ...checkoutForm, name: e.target.value })}
                  />
                </div>
                <div className="space-y-1">
                  <label className="text-[9px] font-bold text-slate-450 uppercase ml-1">Phone Number *</label>
                  <input 
                    required
                    type="text"
                    className="w-full border border-slate-200 rounded-xl px-3 py-2.5 text-xs outline-none focus:border-indigo-500"
                    placeholder="e.g. 08012345678"
                    value={checkoutForm.phone}
                    onChange={(e) => setCheckoutForm({ ...checkoutForm, phone: e.target.value })}
                  />
                </div>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div className="space-y-1">
                  <label className="text-[9px] font-bold text-slate-450 uppercase ml-1">Delivery State *</label>
                  <select
                    value={checkoutForm.state}
                    onChange={(e) => setCheckoutForm({ ...checkoutForm, state: e.target.value })}
                    className="w-full border border-slate-200 rounded-xl px-3 py-2.5 text-xs outline-none focus:border-indigo-500 bg-white"
                  >
                    {NIGERIAN_STATES.map((st) => (
                      <option key={st} value={st}>{st}</option>
                    ))}
                  </select>
                </div>
                <div className="space-y-1">
                  <label className="text-[9px] font-bold text-slate-450 uppercase ml-1">Email (Receipt)</label>
                  <input
                    type="email"
                    className="w-full border border-slate-200 rounded-xl px-3 py-2.5 text-xs outline-none focus:border-indigo-500"
                    placeholder="buyer@email.com"
                    value={checkoutForm.email}
                    onChange={(e) => setCheckoutForm({ ...checkoutForm, email: e.target.value })}
                  />
                </div>
              </div>

              <div className="space-y-1">
                <label className="text-[9px] font-bold text-slate-450 uppercase ml-1">Delivery Address *</label>
                <input 
                  required
                  type="text"
                  className="w-full border border-slate-200 rounded-xl px-3 py-2.5 text-xs outline-none focus:border-indigo-500"
                  placeholder="e.g. 15 Herbert Macaulay Way, Yaba, Lagos"
                  value={checkoutForm.address}
                  onChange={(e) => setCheckoutForm({ ...checkoutForm, address: e.target.value })}
                />
              </div>

              <div className="space-y-1">
                <label className="text-[9px] font-bold text-slate-450 uppercase ml-1">Order Notes / Specifications</label>
                <textarea 
                  className="w-full border border-slate-200 rounded-xl px-3 py-2.5 text-xs outline-none focus:border-indigo-500 resize-none"
                  rows={2}
                  placeholder="e.g. Preferred delivery time, size/color adjustments..."
                  value={checkoutForm.notes}
                  onChange={(e) => setCheckoutForm({ ...checkoutForm, notes: e.target.value })}
                />
              </div>

              <div className="space-y-2 pt-2 border-t border-slate-100">
                <button 
                  type="button"
                  onClick={handlePaystackOnlineCheckout}
                  disabled={isPlacingOrder}
                  className="w-full bg-slate-900 hover:bg-slate-800 disabled:bg-slate-700 text-white font-bold py-3.5 rounded-2xl text-xs flex items-center justify-center gap-2 shadow-lg transition-all cursor-pointer active:scale-98"
                >
                  <ShieldCheck className="w-4 h-4 text-emerald-400" /> Pay Online via Paystack (Cards, Transfer, USSD, OPay)
                </button>

                <button 
                  type="submit"
                  disabled={isPlacingOrder}
                  className="w-full bg-emerald-600 hover:bg-emerald-500 disabled:bg-emerald-400 text-white font-bold py-3.5 rounded-2xl text-xs flex items-center justify-center gap-2 shadow-lg shadow-emerald-200 transition-all cursor-pointer active:scale-98"
                >
                  <MessageCircle className="w-4 h-4" /> Order via WhatsApp (Pay on Delivery / Transfer)
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Product Video Modal Overlay */}
      {selectedVideoProduct && (
        <div className="fixed inset-0 z-50 bg-black/80 backdrop-blur-md flex items-center justify-center p-4">
          <div className="bg-slate-900 text-white rounded-3xl max-w-lg w-full p-5 relative space-y-4 shadow-2xl border border-white/10">
            <button
              onClick={() => setSelectedVideoProduct(null)}
              className="absolute top-4 right-4 bg-white/20 hover:bg-white/30 text-white rounded-full p-2 text-xs font-bold transition-all z-10"
            >
              ✕
            </button>
            <div className="space-y-1">
              <span className="text-[9px] font-black text-pink-400 uppercase tracking-widest">Product Video Demonstration</span>
              <h3 className="text-lg font-bold">{selectedVideoProduct.name}</h3>
            </div>
            <div className="rounded-2xl overflow-hidden bg-black max-h-[60vh] flex items-center justify-center">
              <video
                src={selectedVideoProduct.video_data || selectedVideoProduct.video_url}
                controls
                autoPlay
                className="w-full max-h-[60vh] object-contain rounded-2xl"
              />
            </div>
            <div className="flex items-center justify-between pt-2">
              <span className="text-xl font-black text-emerald-400">₦{parseFloat(selectedVideoProduct.price).toLocaleString()}</span>
              <button
                onClick={() => {
                  addToCart(selectedVideoProduct);
                  setSelectedVideoProduct(null);
                }}
                className="bg-emerald-500 hover:bg-emerald-600 text-white font-bold px-5 py-2.5 rounded-2xl text-xs flex items-center gap-2 shadow-lg"
              >
                <ShoppingBag className="w-4 h-4" /> Add to Order
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Product Detail View Modal */}
      {selectedDetailProduct && (
        <div className="fixed inset-0 bg-black/60 backdrop-blur-sm flex items-center justify-center p-4 z-50 animate-fade-in no-print">
          <div className="bg-white rounded-3xl max-w-xl w-full max-h-[90vh] overflow-y-auto p-6 shadow-2xl space-y-5 relative">
            <button 
              onClick={() => setSelectedDetailProduct(null)} 
              className="absolute top-4 right-4 p-2 bg-slate-100 hover:bg-slate-200 rounded-full transition-all text-slate-500 z-10 cursor-pointer"
            >
              <X className="w-5 h-5" />
            </button>

            {/* Media Image / Video */}
            <div className="aspect-[4/3] rounded-2xl overflow-hidden bg-slate-100 relative shadow-inner">
              {selectedDetailProduct.image_url ? (
                <img src={selectedDetailProduct.image_url} alt={selectedDetailProduct.name} className="w-full h-full object-cover" />
              ) : (
                <div className="w-full h-full flex items-center justify-center text-slate-300">
                  <ShoppingBag className="w-16 h-16" />
                </div>
              )}
              <div className="absolute top-3 left-3 bg-slate-900/90 backdrop-blur-md text-white text-[10px] font-black uppercase px-3 py-1 rounded-full">
                {selectedDetailProduct.product_type || 'PRODUCT'}
              </div>
            </div>

            {/* Title & Price */}
            <div className="space-y-2">
              <div className="flex justify-between items-start">
                <h3 className="text-xl font-black text-slate-900 leading-tight">{selectedDetailProduct.name}</h3>
                <span className="text-lg font-black text-emerald-600 font-mono">₦{parseFloat(selectedDetailProduct.price).toLocaleString()}</span>
              </div>
              {selectedDetailProduct.location && (
                <p className="text-xs text-slate-400 font-bold flex items-center gap-1">
                  <MapPin className="w-3.5 h-3.5 text-indigo-500" /> {selectedDetailProduct.location}
                </p>
              )}
            </div>

            {/* Description */}
            <div className="bg-slate-50 p-4 rounded-2xl border border-slate-100 space-y-1">
              <h4 className="text-[10px] font-black text-slate-400 uppercase tracking-widest">Description & Specifications</h4>
              <p className="text-xs text-slate-700 whitespace-pre-wrap leading-relaxed">
                {selectedDetailProduct.description || 'No detailed description provided for this item.'}
              </p>
            </div>

            {/* Actions */}
            <div className="grid grid-cols-2 gap-3 pt-2">
              <button
                disabled={isProductOutOfStock(selectedDetailProduct)}
                onClick={() => {
                  addToCart(selectedDetailProduct);
                  setSelectedDetailProduct(null);
                }}
                className="py-3.5 px-4 bg-slate-900 hover:bg-indigo-600 disabled:bg-slate-200 disabled:text-slate-400 disabled:cursor-not-allowed text-white rounded-2xl text-xs font-black uppercase tracking-wider flex items-center justify-center gap-2 transition-all shadow-md active:scale-98 cursor-pointer"
              >
                <ShoppingCart className="w-4 h-4" /> {isProductOutOfStock(selectedDetailProduct) ? 'Out of Stock' : 'Add to Order Cart'}
              </button>
              <a
                href={`https://wa.me/${sanitizeWhatsAppNumber(brand?.whatsapp || brand?.phone)}?text=${encodeURIComponent(`Hi ${brand?.businessName}, I would like to order: ${selectedDetailProduct.name} (₦${parseFloat(selectedDetailProduct.price).toLocaleString()})`)}`}
                target="_blank"
                rel="noreferrer"
                className="py-3.5 px-4 bg-emerald-500 hover:bg-emerald-600 text-white rounded-2xl text-xs font-black uppercase tracking-wider flex items-center justify-center gap-2 transition-all shadow-md active:scale-98 cursor-pointer text-decoration-none"
              >
                <MessageCircle className="w-4 h-4" /> Order via WhatsApp
              </a>
            </div>
          </div>
        </div>
      )}

      {/* Storefront Edit Modal */}
      {showStoreEditModal && (
        <div className="fixed inset-0 bg-black/60 backdrop-blur-sm flex items-center justify-center p-4 z-50 animate-fade-in no-print">
          <div className="bg-white rounded-3xl max-w-lg w-full max-h-[90vh] overflow-y-auto p-6 shadow-2xl space-y-5 relative">
            <div className="flex justify-between items-center border-b border-slate-100 pb-3">
              <div>
                <h3 className="font-extrabold text-slate-900 text-lg">Edit Storefront Profile & Hours</h3>
                <p className="text-[10px] text-slate-400">Update business details shown to public visitors</p>
              </div>
              <button onClick={() => setShowStoreEditModal(false)} className="p-2 hover:bg-slate-50 rounded-full">
                <X className="w-5 h-5 text-slate-400" />
              </button>
            </div>

            <form onSubmit={handleSaveStoreProfile} className="space-y-4">
              <div className="space-y-1">
                <label className="text-[10px] font-bold text-slate-500 uppercase ml-1">Business Name</label>
                <input
                  type="text"
                  required
                  value={editStoreForm.businessName}
                  onChange={(e) => setEditStoreForm({ ...editStoreForm, businessName: e.target.value })}
                  className="w-full border border-slate-200 rounded-xl px-3 py-2.5 text-xs font-bold outline-none focus:border-indigo-500"
                />
              </div>

              <div className="space-y-1">
                <label className="text-[10px] font-bold text-slate-500 uppercase ml-1">Tagline / Headline</label>
                <input
                  type="text"
                  value={editStoreForm.tagline}
                  onChange={(e) => setEditStoreForm({ ...editStoreForm, tagline: e.target.value })}
                  placeholder="e.g. Empowering Nigerian Businesses"
                  className="w-full border border-slate-200 rounded-xl px-3 py-2.5 text-xs font-bold outline-none focus:border-indigo-500"
                />
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div className="space-y-1">
                  <label className="text-[10px] font-bold text-slate-500 uppercase ml-1">Phone / WhatsApp</label>
                  <input
                    type="text"
                    value={editStoreForm.phone}
                    onChange={(e) => setEditStoreForm({ ...editStoreForm, phone: e.target.value })}
                    placeholder="e.g. 08123456789"
                    className="w-full border border-slate-200 rounded-xl px-3 py-2.5 text-xs font-bold outline-none focus:border-indigo-500"
                  />
                </div>
                <div className="space-y-1">
                  <label className="text-[10px] font-bold text-slate-500 uppercase ml-1">Email Address</label>
                  <input
                    type="email"
                    value={editStoreForm.email}
                    onChange={(e) => setEditStoreForm({ ...editStoreForm, email: e.target.value })}
                    placeholder="e.g. contact@business.com"
                    className="w-full border border-slate-200 rounded-xl px-3 py-2.5 text-xs font-bold outline-none focus:border-indigo-500"
                  />
                </div>
              </div>

              <div className="space-y-1">
                <label className="text-[10px] font-bold text-slate-500 uppercase ml-1">Physical Office Address / City</label>
                <input
                  type="text"
                  value={editStoreForm.location}
                  onChange={(e) => setEditStoreForm({ ...editStoreForm, location: e.target.value })}
                  placeholder="e.g. Block 10, Yaba Industrial Estate, Lagos"
                  className="w-full border border-slate-200 rounded-xl px-3 py-2.5 text-xs font-bold outline-none focus:border-indigo-500"
                />
              </div>

              <div className="space-y-2 pt-2 border-t border-slate-100">
                <label className="text-[10px] font-black text-slate-400 uppercase tracking-widest">Opening Hours Schedule</label>
                <div className="grid grid-cols-3 gap-2">
                  <div className="space-y-1">
                    <label className="text-[9px] font-bold text-slate-400">Mon - Fri</label>
                    <input
                      type="text"
                      value={editStoreForm.monFri}
                      onChange={(e) => setEditStoreForm({ ...editStoreForm, monFri: e.target.value })}
                      placeholder="8:00 AM - 6:00 PM"
                      className="w-full border border-slate-200 rounded-xl px-2.5 py-2 text-xs outline-none font-bold"
                    />
                  </div>
                  <div className="space-y-1">
                    <label className="text-[9px] font-bold text-slate-400">Saturday</label>
                    <input
                      type="text"
                      value={editStoreForm.saturday}
                      onChange={(e) => setEditStoreForm({ ...editStoreForm, saturday: e.target.value })}
                      placeholder="9:00 AM - 4:00 PM"
                      className="w-full border border-slate-200 rounded-xl px-2.5 py-2 text-xs outline-none font-bold"
                    />
                  </div>
                  <div className="space-y-1">
                    <label className="text-[9px] font-bold text-slate-400">Sunday</label>
                    <input
                      type="text"
                      value={editStoreForm.sunday}
                      onChange={(e) => setEditStoreForm({ ...editStoreForm, sunday: e.target.value })}
                      placeholder="Closed"
                      className="w-full border border-slate-200 rounded-xl px-2.5 py-2 text-xs outline-none font-bold"
                    />
                  </div>
                </div>
              </div>

              <button
                type="submit"
                disabled={isSavingStoreProfile}
                className="w-full py-3.5 bg-indigo-600 hover:bg-indigo-700 text-white font-black text-xs uppercase tracking-wider rounded-2xl shadow-lg transition-all cursor-pointer"
              >
                {isSavingStoreProfile ? 'Saving Details...' : 'Save & Publish Storefront Profile'}
              </button>
            </form>
          </div>
        </div>
      )}

      {/* Payment Confirmation & Instant WhatsApp Dispatch Modal */}
      {paymentConfirmation && (
        <div className="fixed inset-0 bg-black/75 backdrop-blur-md flex items-center justify-center p-4 z-50 animate-fade-in no-print">
          <div className="bg-white rounded-3xl max-w-md w-full p-6 sm:p-8 shadow-2xl text-center space-y-5 animate-in zoom-in-95">
            <div className="w-16 h-16 rounded-full bg-emerald-100 text-emerald-600 mx-auto flex items-center justify-center text-3xl shadow-lg shadow-emerald-100">
              ✓
            </div>
            <div>
              <span className="text-[10px] font-black tracking-widest uppercase bg-emerald-100 text-emerald-800 px-3 py-1 rounded-full">
                Paystack Verified
              </span>
              <h3 className="font-black text-slate-900 text-xl font-heading mt-2">
                Payment Confirmed!
              </h3>
              <p className="text-xs text-slate-500 mt-1">
                Amount Paid: <strong className="text-slate-800">₦{paymentConfirmation.total.toLocaleString()}</strong>
              </p>
              <p className="text-[11px] text-slate-400 font-mono mt-0.5">
                Ref: {paymentConfirmation.reference}
              </p>
            </div>

            <div className="bg-slate-50 p-4 rounded-2xl border border-slate-100 text-left space-y-2 text-xs">
              <p className="text-slate-600 font-semibold">
                🔔 Your order has been registered in the merchant's live dashboard and confirmed via payment gateway.
              </p>
            </div>

            <div className="space-y-2 pt-1">
              {paymentConfirmation.waDispatch?.merchant_wa_url && (
                <a
                  href={paymentConfirmation.waDispatch.merchant_wa_url}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="w-full py-3 bg-emerald-600 hover:bg-emerald-500 text-white font-extrabold text-xs uppercase tracking-wider rounded-xl shadow-md shadow-emerald-600/20 flex items-center justify-center gap-2 transition-all active:scale-98"
                >
                  <span>💬</span> Notify Merchant on WhatsApp
                </a>
              )}

              {paymentConfirmation.waDispatch?.customer_wa_url && (
                <a
                  href={paymentConfirmation.waDispatch.customer_wa_url}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="w-full py-3 bg-slate-900 hover:bg-slate-800 text-white font-bold text-xs uppercase tracking-wider rounded-xl flex items-center justify-center gap-2 transition-all"
                >
                  <span>🧾</span> Send Receipt to WhatsApp
                </a>
              )}

              <button
                onClick={() => setPaymentConfirmation(null)}
                className="w-full py-2.5 text-slate-500 hover:text-slate-800 font-bold text-xs transition-colors"
              >
                Close & Continue Shopping
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};

export default PublicStorefront;

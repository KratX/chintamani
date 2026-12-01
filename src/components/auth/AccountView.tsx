import { useCallback, useEffect, useState, type FormEvent } from 'react';
import {
  ArrowLeft,
  Bell,
  Download,
  Gift,
  Heart,
  LogOut,
  MapPin,
  Package,
  Plus,
  RotateCcw,
  ShieldCheck,
  ShoppingBag,
  Trash2,
  User,
} from 'lucide-react';
import {
  ApiClientError,
  authApi,
  type AuthSessionUser,
  type CustomerAddressDto,
} from '../../lib/auth-client.ts';
import { resolveCatalogImage } from '../../lib/catalog-client.ts';
import { commerceApi } from '../../lib/commerce-client.ts';
import { formatInrMinor } from '../../lib/format-inr.ts';
import { downloadOrderPdfDocument, orderApi } from '../../lib/order-client.ts';
import { pipelineApi } from '../../lib/pipeline-client.ts';
import { formatIstShortDate, shippingApi } from '../../lib/shipping-client.ts';
import type {
  ConsentAuditEntryDto,
  CustomerConsentRecordDto,
} from '../../adapters/kafka-qstash-pipeline.ts';
import type { BuyAgainItemDto, WishlistItemDto } from '../../services/commerce-store.ts';
import type { OrderDto } from '../../services/order-store.ts';
import type { PinDirectoryRecord } from '../../services/shipping-store.ts';
import { Button, StatusIndicator } from '../ui/Primitives.tsx';
import { AccountSupportSection } from './AccountSupportSection.tsx';

export interface AccountViewProps {
  token: string | null;
  user: AuthSessionUser | null;
  onOpenAuthModal: () => void;
  onSignOut: () => Promise<void>;
  onUserUpdated: (patch: Partial<AuthSessionUser>) => void;
  onAddSkuToBag?: (sku: string, variantId?: string) => void;
  onNavigate: (path: string) => void;
}

export function AccountView({
  token,
  user,
  onOpenAuthModal,
  onSignOut,
  onUserUpdated,
  onAddSkuToBag,
  onNavigate,
}: AccountViewProps) {
  const [addresses, setAddresses] = useState<CustomerAddressDto[]>([]);
  const [orders, setOrders] = useState<OrderDto[]>([]);
  const [wishlistItems, setWishlistItems] = useState<WishlistItemDto[]>([]);
  const [buyAgainItems, setBuyAgainItems] = useState<BuyAgainItemDto[]>([]);
  const [consent, setConsent] = useState<CustomerConsentRecordDto | null>(null);
  const [consentAudit, setConsentAudit] = useState<ConsentAuditEntryDto[]>([]);
  const [savingConsentKey, setSavingConsentKey] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [noticeMsg, setNoticeMsg] = useState<string | null>(null);

  const [editName, setEditName] = useState(user?.name ?? '');
  const [showAddForm, setShowAddForm] = useState(false);

  // New India address form
  const [label, setLabel] = useState('Home');
  const [recipientName, setRecipientName] = useState(user?.name ?? '');
  const [phone, setPhone] = useState(user?.phoneE164 ?? '');
  const [line1, setLine1] = useState('');
  const [landmark, setLandmark] = useState('');
  const [city, setCity] = useState('');
  const [stateCode, setStateCode] = useState('MH');
  const [pinCode, setPinCode] = useState('');
  const [pinLookup, setPinLookup] = useState<PinDirectoryRecord | null>(null);
  const [pinLookupError, setPinLookupError] = useState<string | null>(null);
  const [pinLookupBusy, setPinLookupBusy] = useState(false);

  useEffect(() => {
    if (pinCode.length !== 6) {
      setPinLookup(null);
      setPinLookupError(null);
      return;
    }
    let active = true;
    setPinLookupBusy(true);
    setPinLookupError(null);
    shippingApi
      .lookupPin(pinCode)
      .then(({ pin }) => {
        if (!active) return;
        setPinLookup(pin);
        setCity(pin.city);
        setStateCode(pin.stateCode);
      })
      .catch((err) => {
        if (!active) return;
        setPinLookup(null);
        setPinLookupError(
          err instanceof ApiClientError ? err.message : 'Unable to verify Indian PIN code.',
        );
      })
      .finally(() => {
        if (active) setPinLookupBusy(false);
      });
    return () => {
      active = false;
    };
  }, [pinCode]);

  const loadAccountData = useCallback(async () => {
    if (!token) return;
    setLoading(true);
    setErrorMsg(null);
    try {
      const [profile, addrRes, ordersRes, wishRes, buyAgainRes, consentRes] = await Promise.all([
        authApi.getProfile(token),
        authApi.listAddresses(token),
        orderApi.listCustomerOrders(token),
        commerceApi.listWishlist(token),
        commerceApi.listBuyAgain(token),
        pipelineApi.getMyConsents(token),
      ]);
      setEditName(profile.name);
      setRecipientName((prev) => prev || profile.name);
      if (profile.phoneE164) setPhone((prev) => prev || profile.phoneE164!);
      setAddresses(addrRes.addresses);
      setOrders(ordersRes.orders);
      setWishlistItems(wishRes.items);
      setBuyAgainItems(buyAgainRes.items);
      setConsent(consentRes.consent);
      setConsentAudit(consentRes.auditTrail);
    } catch (err) {
      setErrorMsg(err instanceof ApiClientError ? err.message : 'Unable to load account details.');
    } finally {
      setLoading(false);
    }
  }, [token]);

  useEffect(() => {
    void loadAccountData();
  }, [loadAccountData]);

  const handleSaveProfile = async (e: FormEvent) => {
    e.preventDefault();
    if (!token) return;
    setErrorMsg(null);
    setNoticeMsg(null);
    try {
      const updated = await authApi.updateProfile(token, { name: editName });
      onUserUpdated({ name: updated.name });
      setNoticeMsg('Profile updated.');
    } catch (err) {
      setErrorMsg(err instanceof ApiClientError ? err.message : 'Failed to update profile.');
    }
  };

  const handleAddAddress = async (e: FormEvent) => {
    e.preventDefault();
    if (!token) return;
    setErrorMsg(null);
    setNoticeMsg(null);
    try {
      const created = await authApi.createAddress(token, {
        label,
        recipientName,
        phone,
        line1,
        landmark: landmark || undefined,
        city,
        stateCode,
        pinCode,
      });
      setAddresses((prev) => [created, ...prev]);
      setShowAddForm(false);
      setLine1('');
      setLandmark('');
      setCity('');
      setPinCode('');
      setNoticeMsg('Indian delivery address saved.');
    } catch (err) {
      setErrorMsg(err instanceof ApiClientError ? err.message : 'Could not save address.');
    }
  };

  const handleDeleteAddress = async (addressId: string) => {
    if (!token) return;
    setErrorMsg(null);
    try {
      await authApi.deleteAddress(token, addressId);
      setAddresses((prev) => prev.filter((a) => a.id !== addressId));
    } catch (err) {
      setErrorMsg(err instanceof ApiClientError ? err.message : 'Could not remove address.');
    }
  };

  const handleRemoveWishlist = async (productId: string) => {
    if (!token) return;
    try {
      const res = await commerceApi.removeWishlistItem(token, productId);
      setWishlistItems(res.items);
    } catch (err) {
      setErrorMsg(err instanceof ApiClientError ? err.message : 'Could not remove saved item.');
    }
  };

  const handleToggleConsent = async (
    key: 'whatsappUtility' | 'emailPromotional' | 'whatsappPromotional' | 'analyticsCookies',
    nextValue: boolean,
  ) => {
    if (!token) return;
    const prevConsent = consent;
    if (prevConsent) {
      setConsent({ ...prevConsent, [key]: nextValue });
    }
    setSavingConsentKey(key);
    setErrorMsg(null);
    setNoticeMsg(null);
    try {
      const res = await pipelineApi.updateMyConsents(token, {
        [key]: nextValue,
        source: 'account_settings',
      });
      setConsent(res.consent);
      if (res.auditEntries.length > 0) {
        setConsentAudit((prev) => [...res.auditEntries, ...prev].slice(0, 20));
      }
      setNoticeMsg('Communication preference updated and recorded in your DPDP consent log.');
    } catch (err) {
      if (prevConsent) setConsent(prevConsent);
      setErrorMsg(
        err instanceof ApiClientError ? err.message : 'Unable to save communication preference.',
      );
    } finally {
      setSavingConsentKey(null);
    }
  };

  return (
    <div className="min-h-screen bg-[#FAF7F2] text-[#1C1714]">
      <header className="border-b border-[#DFD6C7] bg-white">
        <div className="mx-auto flex h-16 max-w-5xl items-center justify-between px-4 sm:px-6">
          <button
            type="button"
            onClick={() => onNavigate('/')}
            className="inline-flex items-center gap-2 text-xs font-medium text-[#5A4F47] hover:text-[#7C2D12] cursor-pointer"
          >
            <ArrowLeft className="h-4 w-4" />
            <span>Back to CHINTAMANI</span>
          </button>
          <span className="font-display text-xl font-semibold tracking-[0.16em] text-[#7C2D12]">
            CHINTAMANI
          </span>
          {user ? (
            <Button variant="secondary" size="sm" onClick={() => void onSignOut()}>
              <LogOut className="h-3.5 w-3.5" />
              <span>Sign Out</span>
            </Button>
          ) : (
            <Button variant="primary" size="sm" onClick={onOpenAuthModal}>
              Sign In
            </Button>
          )}
        </div>
      </header>

      <main className="mx-auto max-w-5xl px-4 sm:px-6 py-10 space-y-8">
        {!user || !token ? (
          <section className="border border-[#DFD6C7] bg-white p-10 text-center space-y-4">
            <User className="mx-auto h-8 w-8 text-[#9A6B2F]" />
            <h1 className="font-display text-3xl font-semibold text-[#1C1714]">
              Your CHINTAMANI Account
            </h1>
            <p className="mx-auto max-w-md text-sm text-[#5A4F47]">
              Sign in with your Indian mobile number (+91 OTP) or email to manage your saved delivery addresses and order history.
            </p>
            <Button variant="primary" size="md" onClick={onOpenAuthModal}>
              Sign In or Create Account
            </Button>
          </section>
        ) : (
          <>
            <div className="flex flex-col sm:flex-row sm:items-end sm:justify-between gap-3 border-b border-[#DFD6C7] pb-5">
              <div>
                <p className="text-[11px] font-semibold uppercase tracking-[0.2em] text-[#9A6B2F]">
                  Verified Account &middot; Ownership-Scoped DAL
                </p>
                <h1 className="mt-1 font-display text-3xl font-semibold text-[#1C1714]">
                  Namaste, {user.name}
                </h1>
              </div>
              <StatusIndicator
                tone="nominal"
                label={user.phoneE164 ? `Verified · ${user.phoneE164}` : `Signed in · ${user.email}`}
              />
            </div>

            {errorMsg && (
              <div className="border-l-2 border-[#991B1B] bg-[#FEF2F2] px-4 py-3 text-sm text-[#991B1B]">
                {errorMsg}
              </div>
            )}
            {noticeMsg && (
              <div className="border-l-2 border-[#2D5A3D] bg-[#F2F7F4] px-4 py-3 text-sm text-[#2D5A3D]">
                {noticeMsg}
              </div>
            )}

            <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
              {/* Profile Card */}
              <section className="border border-[#DFD6C7] bg-white p-6 space-y-4">
                <div className="flex items-center gap-2 text-sm font-semibold text-[#1C1714]">
                  <ShieldCheck className="h-4 w-4 text-[#2D5A3D]" />
                  <h2>Account Profile</h2>
                </div>
                <form onSubmit={handleSaveProfile} className="space-y-3.5">
                  <div>
                    <label className="block text-[11px] font-semibold uppercase tracking-[0.14em] text-[#5A4F47]">
                      Display Name
                    </label>
                    <input
                      type="text"
                      required
                      minLength={2}
                      value={editName}
                      onChange={(e) => setEditName(e.target.value)}
                      className="mt-1 w-full border border-[#C6B9A6] bg-[#FAF7F2] px-3 py-2 text-sm text-[#1C1714] focus:border-[#7C2D12] focus:bg-white focus:outline-none"
                    />
                  </div>
                  {user.email && (
                    <div>
                      <p className="text-[11px] font-semibold uppercase tracking-[0.14em] text-[#5A4F47]">
                        Email
                      </p>
                      <p className="mt-0.5 text-sm text-[#3E352F]">{user.email}</p>
                    </div>
                  )}
                  {user.phoneE164 && (
                    <div>
                      <p className="text-[11px] font-semibold uppercase tracking-[0.14em] text-[#5A4F47]">
                        Mobile (+91)
                      </p>
                      <p className="mt-0.5 font-mono text-sm text-[#3E352F]">{user.phoneE164}</p>
                    </div>
                  )}
                  <Button type="submit" variant="secondary" size="sm" className="w-full">
                    Save Name
                  </Button>
                </form>
              </section>

              {/* Saved India Addresses */}
              <section className="lg:col-span-2 border border-[#DFD6C7] bg-white p-6 space-y-5">
                <div className="flex items-center justify-between border-b border-[#E6DDD0] pb-4">
                  <div className="flex items-center gap-2">
                    <MapPin className="h-4 w-4 text-[#7C2D12]" />
                    <h2 className="text-sm font-semibold text-[#1C1714]">
                      Saved India Delivery Addresses
                    </h2>
                  </div>
                  <Button
                    variant="secondary"
                    size="sm"
                    onClick={() => setShowAddForm((prev) => !prev)}
                  >
                    <Plus className="h-3.5 w-3.5" />
                    <span>{showAddForm ? 'Cancel' : 'Add Address'}</span>
                  </Button>
                </div>

                {showAddForm && (
                  <form
                    onSubmit={handleAddAddress}
                    className="grid grid-cols-1 sm:grid-cols-2 gap-3.5 border border-[#DFD6C7] bg-[#FAF7F2] p-4"
                  >
                    <input
                      type="text"
                      required
                      value={label}
                      onChange={(e) => setLabel(e.target.value)}
                      placeholder="Label (Home / Temple / Office)"
                      className="border border-[#C6B9A6] bg-white px-3 py-2 text-sm"
                    />
                    <input
                      type="text"
                      required
                      value={recipientName}
                      onChange={(e) => setRecipientName(e.target.value)}
                      placeholder="Recipient full name"
                      className="border border-[#C6B9A6] bg-white px-3 py-2 text-sm"
                    />
                    <input
                      type="tel"
                      required
                      value={phone}
                      onChange={(e) => setPhone(e.target.value)}
                      placeholder="+91 98765 43210"
                      className="border border-[#C6B9A6] bg-white px-3 py-2 text-sm font-mono"
                    />
                    <div className="space-y-1">
                      <input
                        type="text"
                        required
                        maxLength={6}
                        value={pinCode}
                        onChange={(e) => setPinCode(e.target.value.replace(/\D/g, '').slice(0, 6))}
                        placeholder="6-digit PIN code (e.g. 400001)"
                        className="w-full border border-[#C6B9A6] bg-white px-3 py-2 text-sm font-mono"
                      />
                      {pinLookupBusy && (
                        <p className="text-[11px] text-[#5A4F47]">Checking India Post PIN directory...</p>
                      )}
                      {pinLookup && (
                        <p
                          className={`text-[11px] font-medium ${
                            pinLookup.serviceable ? 'text-[#2D5A3D]' : 'text-[#991B1B]'
                          }`}
                        >
                          India Post: {pinLookup.city}, {pinLookup.stateName} ({pinLookup.stateCode}) &middot;{' '}
                          {!pinLookup.serviceable
                            ? 'Currently unserviceable'
                            : pinLookup.codAvailable
                              ? 'Prepaid & COD eligible'
                              : 'Prepaid-only PIN'}
                        </p>
                      )}
                      {pinLookupError && (
                        <p className="text-[11px] text-[#991B1B]">{pinLookupError}</p>
                      )}
                    </div>
                    <input
                      type="text"
                      required
                      value={line1}
                      onChange={(e) => setLine1(e.target.value)}
                      placeholder="House / Flat, Street Address"
                      className="sm:col-span-2 border border-[#C6B9A6] bg-white px-3 py-2 text-sm"
                    />
                    <input
                      type="text"
                      value={landmark}
                      onChange={(e) => setLandmark(e.target.value)}
                      placeholder="Nearby Landmark (optional)"
                      className="sm:col-span-2 border border-[#C6B9A6] bg-white px-3 py-2 text-sm"
                    />
                    <input
                      type="text"
                      required
                      value={city}
                      onChange={(e) => setCity(e.target.value)}
                      placeholder="City (e.g. Mumbai)"
                      className="border border-[#C6B9A6] bg-white px-3 py-2 text-sm"
                    />
                    <input
                      type="text"
                      required
                      maxLength={2}
                      value={stateCode}
                      onChange={(e) => setStateCode(e.target.value.toUpperCase().slice(0, 2))}
                      placeholder="State Code (e.g. MH, DL, KA)"
                      className="border border-[#C6B9A6] bg-white px-3 py-2 text-sm font-mono uppercase"
                    />
                    <div className="sm:col-span-2 flex justify-end">
                      <Button type="submit" variant="primary" size="sm">
                        Save Delivery Address
                      </Button>
                    </div>
                  </form>
                )}

                {loading ? (
                  <p className="text-sm text-[#5A4F47]">Loading your addresses...</p>
                ) : addresses.length === 0 ? (
                  <p className="text-sm text-[#5A4F47] py-4">
                    No saved addresses yet. Add a delivery address with a 6-digit Indian PIN code and landmark.
                  </p>
                ) : (
                  <ul className="divide-y divide-[#E6DDD0]">
                    {addresses.map((addr) => (
                      <li key={addr.id} className="py-4 flex items-start justify-between gap-4">
                        <div className="space-y-0.5 text-sm">
                          <div className="flex items-center gap-2">
                            <span className="font-semibold text-[#1C1714]">{addr.recipientName}</span>
                            <span className="font-mono text-[11px] uppercase tracking-wider text-[#9A6B2F]">
                              [{addr.label}]
                            </span>
                          </div>
                          <p className="text-[#3E352F]">{addr.line1}</p>
                          {addr.landmark && (
                            <p className="text-xs text-[#5A4F47]">Landmark: {addr.landmark}</p>
                          )}
                          <p className="text-[#3E352F]">
                            {addr.city}, {addr.stateCode} &mdash;{' '}
                            <span className="font-mono">{addr.pinCode}</span>
                          </p>
                          <p className="font-mono text-xs text-[#5A4F47]">{addr.phoneE164}</p>
                        </div>
                        <button
                          type="button"
                          aria-label={`Delete ${addr.label} address`}
                          onClick={() => void handleDeleteAddress(addr.id)}
                          className="p-1.5 text-[#786B60] hover:text-[#991B1B] cursor-pointer"
                        >
                          <Trash2 className="h-4 w-4" />
                        </button>
                      </li>
                    ))}
                  </ul>
                )}
              </section>
            </div>

            {/* Stage 5 Saved Wishlist & Buy Again */}
            <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
              <section className="border border-[#DFD6C7] bg-white p-6 space-y-4">
                <div className="flex items-center justify-between border-b border-[#E6DDD0] pb-3">
                  <div className="flex items-center gap-2">
                    <Heart className="h-4 w-4 text-[#7C2D12]" />
                    <h2 className="font-display text-xl font-semibold text-[#1C1714]">
                      Saved Wishlist ({wishlistItems.length})
                    </h2>
                  </div>
                  <Button variant="secondary" size="sm" onClick={() => onNavigate('/shop')}>
                    Browse Craft
                  </Button>
                </div>

                {wishlistItems.length === 0 ? (
                  <p className="text-sm text-[#5A4F47] py-4">
                    No saved items yet. Tap the heart icon on any sacred craft item to keep it here for future festivals or gifting.
                  </p>
                ) : (
                  <ul className="divide-y divide-[#E6DDD0]">
                    {wishlistItems.map((item) => (
                      <li key={item.id} className="py-3.5 flex items-center gap-3.5">
                        <img
                          src={resolveCatalogImage(item.imageKey, item.imageUrl)}
                          alt={item.title}
                          className="h-14 w-14 object-cover border border-[#E6DDD0] bg-[#F3ECE1] shrink-0"
                        />
                        <div className="flex-1 min-w-0">
                          <button
                            type="button"
                            onClick={() => onNavigate(`/product/${item.slug}`)}
                            className="text-sm font-semibold text-[#1C1714] hover:text-[#7C2D12] text-left truncate block w-full cursor-pointer"
                          >
                            {item.title}
                          </button>
                          <p className="font-mono text-xs text-[#5A4F47]">
                            {formatInrMinor(item.mrpMinor)} &middot; {item.primaryVariantLabel}
                          </p>
                        </div>
                        <div className="flex items-center gap-2 shrink-0">
                          {onAddSkuToBag && (
                            <Button
                              variant="secondary"
                              size="sm"
                              onClick={() => onAddSkuToBag(item.primarySku, item.primaryVariantId)}
                            >
                              <ShoppingBag className="h-3.5 w-3.5" />
                              Add
                            </Button>
                          )}
                          <button
                            type="button"
                            aria-label={`Remove ${item.title} from wishlist`}
                            onClick={() => void handleRemoveWishlist(item.productId)}
                            className="p-1.5 text-[#786B60] hover:text-[#991B1B] cursor-pointer"
                          >
                            <Trash2 className="h-4 w-4" />
                          </button>
                        </div>
                      </li>
                    ))}
                  </ul>
                )}
              </section>

              <section className="border border-[#DFD6C7] bg-white p-6 space-y-4">
                <div className="flex items-center gap-2 border-b border-[#E6DDD0] pb-3">
                  <RotateCcw className="h-4 w-4 text-[#9A6B2F]" />
                  <h2 className="font-display text-xl font-semibold text-[#1C1714]">
                    Buy Again ({buyAgainItems.length})
                  </h2>
                </div>

                {buyAgainItems.length === 0 ? (
                  <p className="text-sm text-[#5A4F47] py-4">
                    Your previously delivered essentials will appear here for 1-click replenishment once orders complete.
                  </p>
                ) : (
                  <ul className="divide-y divide-[#E6DDD0]">
                    {buyAgainItems.map((item) => (
                      <li key={item.variantId} className="py-3.5 flex items-center gap-3.5">
                        <img
                          src={resolveCatalogImage(item.imageKey, item.imageUrl)}
                          alt={item.title}
                          className="h-14 w-14 object-cover border border-[#E6DDD0] bg-[#F3ECE1] shrink-0"
                        />
                        <div className="flex-1 min-w-0">
                          <p className="text-sm font-semibold text-[#1C1714] truncate">{item.title}</p>
                          <p className="font-mono text-xs text-[#5A4F47]">
                            {formatInrMinor(item.currentMrpMinor)} &middot; Ordered {item.timesPurchased}×
                          </p>
                        </div>
                        {onAddSkuToBag && (
                          <Button
                            variant="primary"
                            size="sm"
                            onClick={() => onAddSkuToBag(item.sku, item.variantId)}
                          >
                            Reorder
                          </Button>
                        )}
                      </li>
                    ))}
                  </ul>
                )}
              </section>
            </div>

            {/* Stage 7 — Ownership-Scoped Order History & Private PDF Downloads */}
            <section className="border border-[#DFD6C7] bg-white p-6 space-y-4">
              <div className="flex items-center justify-between border-b border-[#E6DDD0] pb-3">
                <div className="flex items-center gap-2">
                  <Package className="h-4 w-4 text-[#9A6B2F]" />
                  <h2 className="font-display text-xl font-semibold text-[#1C1714]">
                    Your Orders &amp; Invoices ({orders.length})
                  </h2>
                </div>
                <span className="text-[11px] text-[#5A4F47]">Ownership-Scoped Private PDFs</span>
              </div>

              {orders.length === 0 ? (
                <p className="text-sm text-[#5A4F47] py-4">
                  No orders placed yet. Placed orders, Mon–Sat dispatch dates, and private tax
                  invoices will appear here.
                </p>
              ) : (
                <div className="divide-y divide-[#E6DDD0]">
                  {orders.map((ord) => (
                    <div
                      key={ord.id}
                      className="py-4 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3"
                    >
                      <div className="space-y-1 text-xs">
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="font-mono font-semibold text-[#1C1714]">
                            {ord.orderNumber}
                          </span>
                          <StatusIndicator
                            tone={
                              ord.status === 'delivered' || ord.status === 'confirmed'
                                ? 'nominal'
                                : 'warning'
                            }
                            label={ord.status.replace(/_/g, ' ')}
                          />
                          {ord.isGiftOrder && (
                            <span className="text-[11px] font-medium text-[#9A6B2F]">
                              &middot; Gift Order
                            </span>
                          )}
                        </div>
                        <p className="text-[#5A4F47]">
                          {ord.items.length} item(s) &middot; Total{' '}
                          <strong className="font-mono text-[#1C1714]">
                            {formatInrMinor(ord.payableMinor)}
                          </strong>{' '}
                          &middot; Est. Dispatch {formatIstShortDate(ord.estimatedDispatchDateIst)}
                        </p>
                        {ord.shareTrackingLink && (ord.courierName || ord.awbNumber) && (
                          <p className="text-[11px] text-[#2D5A3D]">
                            Tracking: {ord.courierName ?? 'Courier'}{' '}
                            {ord.awbNumber ? `· AWB ${ord.awbNumber}` : ''}
                            {ord.trackingUrl && (
                              <>
                                {' '}
                                &middot;{' '}
                                <a
                                  href={ord.trackingUrl}
                                  target="_blank"
                                  rel="noreferrer"
                                  className="underline"
                                >
                                  Open Tracking Link
                                </a>
                              </>
                            )}
                          </p>
                        )}
                      </div>

                      <div className="flex flex-wrap items-center gap-2 shrink-0">
                        {ord.invoiceNumber && (
                          <Button
                            variant="secondary"
                            size="sm"
                            onClick={() =>
                              void downloadOrderPdfDocument({
                                orderNumber: ord.orderNumber,
                                docType: 'invoice',
                                token,
                              }).catch((err) =>
                                setErrorMsg(
                                  err instanceof ApiClientError
                                    ? err.message
                                    : 'Unable to download invoice PDF.',
                                ),
                              )
                            }
                          >
                            <Download className="h-3.5 w-3.5" />
                            <span>Invoice PDF</span>
                          </Button>
                        )}
                        {ord.isGiftOrder && (
                          <Button
                            variant="secondary"
                            size="sm"
                            onClick={() =>
                              void downloadOrderPdfDocument({
                                orderNumber: ord.orderNumber,
                                docType: 'gift_slip',
                                token,
                              }).catch((err) =>
                                setErrorMsg(
                                  err instanceof ApiClientError
                                    ? err.message
                                    : 'Unable to download gift slip PDF.',
                                ),
                              )
                            }
                          >
                            <Gift className="h-3.5 w-3.5" />
                            <span>Gift Slip</span>
                          </Button>
                        )}
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </section>

            {/* Stage 9 — Customer Support Tickets & Private Photo Evidence */}
            <AccountSupportSection token={token} orders={orders} />

            {/* Stage 8 — DPDP Granular Communication & Privacy Consents */}
            <section className="border border-[#DFD6C7] bg-white p-6 space-y-5">
              <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2 border-b border-[#E6DDD0] pb-4">
                <div className="flex items-center gap-2">
                  <Bell className="h-4 w-4 text-[#7C2D12]" />
                  <h2 className="font-display text-xl font-semibold text-[#1C1714]">
                    Communication &amp; Privacy Consents (DPDP)
                  </h2>
                </div>
                <StatusIndicator tone="nominal" label="Granular Opt-In Ledger" />
              </div>

              <p className="text-xs leading-relaxed text-[#5A4F47]">
                Transactional order confirmations, Mon&ndash;Sat dispatch updates, and GST/Bill of Supply invoices remain active for legal compliance. Choose your optional channels below — every change is recorded with a timestamp.
              </p>

              <div className="divide-y divide-[#E6DDD0] border border-[#E6DDD0]">
                <div className="flex items-start justify-between gap-4 bg-[#FAF7F2] px-4 py-3.5">
                  <div>
                    <p className="text-sm font-medium text-[#1C1714]">
                      Transactional Order &amp; Invoice Emails
                    </p>
                    <p className="text-xs text-[#5A4F47]">
                      Required for order confirmation, honest backorder notices, and sequential PDF invoices.
                    </p>
                  </div>
                  <span className="font-mono text-[11px] font-semibold uppercase tracking-wider text-[#2D5A3D] shrink-0">
                    Always Active
                  </span>
                </div>

                {(
                  [
                    {
                      key: 'whatsappUtility' as const,
                      label: 'WhatsApp Utility Updates',
                      desc: 'Order confirmation, dispatch milestones, and artisan restock notices on WhatsApp.',
                    },
                    {
                      key: 'emailPromotional' as const,
                      label: 'Email Festival Releases',
                      desc: 'Quiet seasonal craft releases and pre-festival brass & Rudraksha announcements.',
                    },
                    {
                      key: 'whatsappPromotional' as const,
                      label: 'WhatsApp Offers & Releases',
                      desc: 'Occasional festival collection highlights on WhatsApp (never daily spam).',
                    },
                    {
                      key: 'analyticsCookies' as const,
                      label: 'Privacy-Respecting Analytics Cookies',
                      desc: 'Helps improve storefront speed and craft discovery without third-party ad trackers.',
                    },
                  ] as const
                ).map((item) => {
                  const checked = Boolean(consent?.[item.key]);
                  const isBusy = savingConsentKey === item.key;
                  return (
                    <label
                      key={item.key}
                      className="flex items-start justify-between gap-4 px-4 py-3.5 hover:bg-[#FAF7F2]/60 cursor-pointer"
                    >
                      <div className="space-y-0.5">
                        <span className="block text-sm font-medium text-[#1C1714]">
                          {item.label}
                        </span>
                        <span className="block text-xs text-[#5A4F47]">{item.desc}</span>
                      </div>
                      <input
                        type="checkbox"
                        checked={checked}
                        disabled={isBusy || !consent}
                        aria-label={item.label}
                        onChange={(e) => void handleToggleConsent(item.key, e.target.checked)}
                        className="mt-1 h-4 w-4 accent-[#7C2D12] cursor-pointer shrink-0"
                      />
                    </label>
                  );
                })}
              </div>

              {consentAudit.length > 0 && (
                <div className="pt-1">
                  <p className="text-[11px] font-semibold uppercase tracking-[0.14em] text-[#5A4F47]">
                    Recent Consent Changes ({consentAudit.length})
                  </p>
                  <ul className="mt-2 space-y-1 text-xs text-[#5A4F47]">
                    {consentAudit.slice(0, 4).map((entry) => (
                      <li key={entry.id} className="font-mono text-[11px]">
                        {entry.recordedAt.slice(0, 19).replace('T', ' ')} &middot; {entry.channelKey}:{' '}
                        {entry.previousValue ? 'ON' : 'OFF'} &rarr; {entry.newValue ? 'ON' : 'OFF'}
                      </li>
                    ))}
                  </ul>
                </div>
              )}
            </section>
          </>
        )}
      </main>
    </div>
  );
}

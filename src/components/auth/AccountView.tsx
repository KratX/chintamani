import { useCallback, useEffect, useState, type FormEvent } from 'react';
import { AnimatePresence, motion } from 'motion/react';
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
import { AnimatedGliderTabs } from '../gallery/AnimatedGliderTabs.tsx';
import { usePrefersReducedMotion } from '../motion/AnimePrimitives.tsx';
import { ChintamaniWordmark, LuxButton } from '../storefront/StorefrontMotifs.tsx';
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

type AccountTabId = 'orders' | 'addresses' | 'saved' | 'support' | 'privacy';

const INPUT_CLASS =
  'w-full min-h-[44px] rounded-[var(--r-btn)] border border-[var(--line-strong)] bg-[var(--g-main)] px-3.5 py-2.5 text-[15px] text-[var(--ink)] placeholder:text-[var(--muted)] transition-colors focus:border-[var(--action)] focus:bg-[var(--card)] focus:outline-none';

const FORM_INPUT_CLASS =
  'w-full min-h-[44px] rounded-[var(--r-btn)] border border-[var(--line-strong)] bg-[var(--card)] px-3.5 py-2.5 text-[15px] text-[var(--ink)] placeholder:text-[var(--muted)] focus:border-[var(--action)] focus:outline-none';

export function AccountView({
  token,
  user,
  onOpenAuthModal,
  onSignOut,
  onUserUpdated,
  onAddSkuToBag,
  onNavigate,
}: AccountViewProps) {
  const reduced = usePrefersReducedMotion();
  const [activeTab, setActiveTab] = useState<AccountTabId>('orders');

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
      setNoticeMsg('Profile name updated.');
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
    <div className="min-h-screen bg-[var(--g-main)] text-[var(--ink)]">
      {/* Fixed Opaque Single-Row Account Navigation */}
      <header className="unslop-nav">
        <div className="wrap h-full flex items-center justify-between gap-4">
          <a href="#top" className="skip-link">
            Skip to account
          </a>

          <button
            type="button"
            onClick={() => onNavigate('/')}
            className="ts-link text-[14px] font-medium text-[var(--muted)] hover:text-[var(--ink)]"
          >
            <ArrowLeft className="h-4 w-4" strokeWidth={1.5} />
            <span>Back to store</span>
          </button>

          <button
            type="button"
            onClick={() => onNavigate('/')}
            aria-label="Chintamani home"
            className="cursor-pointer"
          >
            <ChintamaniWordmark />
          </button>

          {user ? (
            <LuxButton variant="secondary" size="sm" onClick={() => void onSignOut()}>
              <LogOut className="h-4 w-4" />
              <span>Sign out</span>
            </LuxButton>
          ) : (
            <LuxButton variant="primary" size="sm" onClick={onOpenAuthModal}>
              Sign in
            </LuxButton>
          )}
        </div>
      </header>

      <main id="top" className="wrap pt-[calc(var(--nav)+40px)] pb-20 space-y-8">
        {!user || !token ? (
          <section className="mx-auto max-w-xl ts-card p-10 sm:p-14 text-center space-y-5">
            <User className="mx-auto h-7 w-7 text-[var(--action)]" />
            <h1 className="font-display text-[clamp(30px,4vw,40px)] font-normal leading-[1.08] tracking-[-0.02em] text-[var(--ink)]">
              Your customer account
            </h1>
            <p className="mx-auto max-w-md text-[16px] leading-[1.6] text-[var(--ink-soft)]">
              Sign in with your Indian mobile number (+91 OTP) or email to access tax invoices,
              saved delivery addresses, wishlist items, and care requests.
            </p>
            <LuxButton variant="primary" size="md" onClick={onOpenAuthModal}>
              Sign in or create account
            </LuxButton>
          </section>
        ) : (
          <>
            {/* Customer Header */}
            <div className="flex flex-col sm:flex-row sm:items-end sm:justify-between gap-4 border-b border-[var(--line)] pb-6">
              <div>
                <p className="text-[13px] font-medium text-[var(--muted)]">
                  Customer account · CHINTAMANI Mumbai
                </p>
                <h1 className="mt-1.5 font-display text-[clamp(32px,4vw,44px)] font-normal leading-[1.08] tracking-[-0.025em] text-[var(--ink)]">
                  Namaste, {user.name}
                </h1>
              </div>
              <div className="inline-flex items-center gap-2 rounded-[var(--r-btn)] border border-[var(--action)]/30 bg-[#e5ede8] px-3.5 py-2 font-mono text-[13px] text-[var(--action)]">
                <ShieldCheck className="h-4 w-4 shrink-0" />
                <span>
                  {user.phoneE164 ? `Verified · ${user.phoneE164}` : `Signed in · ${user.email}`}
                </span>
              </div>
            </div>

            {errorMsg && (
              <div className="rounded-[var(--r-btn)] border border-[#9b2c2c]/35 bg-[#fef2f2] px-4 py-3 text-[14px] text-[#9b2c2c]">
                {errorMsg}
              </div>
            )}
            {noticeMsg && (
              <div className="rounded-[var(--r-btn)] border border-[var(--action)]/30 bg-[#e5ede8] px-4 py-3 text-[14px] text-[var(--action)]">
                {noticeMsg}
              </div>
            )}

            {/* Account Section Tabs */}
            <AnimatedGliderTabs
              ariaLabel="Account sections"
              layoutGroupId="account-workspace-tabs"
              variant="underline"
              value={activeTab}
              onChange={setActiveTab}
              options={[
                { id: 'orders', label: 'Orders & Invoices', count: orders.length },
                { id: 'addresses', label: 'Addresses & Profile', count: addresses.length },
                {
                  id: 'saved',
                  label: 'Saved & Buy Again',
                  count: wishlistItems.length + buyAgainItems.length,
                },
                { id: 'support', label: 'Care & Support' },
                { id: 'privacy', label: 'Privacy & DPDP' },
              ]}
            />

            <AnimatePresence mode="wait">
              {activeTab === 'orders' && (
                <motion.section
                  key="tab-orders"
                  initial={reduced ? false : { opacity: 0, y: 8 }}
                  animate={{ opacity: 1, y: 0 }}
                  exit={reduced ? undefined : { opacity: 0, y: -6 }}
                  transition={{ duration: 0.18 }}
                  className="ts-card p-6 sm:p-8 space-y-5"
                >
                  <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2 border-b border-[var(--line)] pb-4">
                    <div className="flex items-center gap-2.5">
                      <Package className="h-4 w-4 text-[var(--action)]" />
                      <h2 className="font-display text-[24px] font-normal text-[var(--ink)]">
                        Your orders &amp; invoices
                      </h2>
                    </div>
                    <span className="font-mono text-[13px] text-[var(--muted)]">
                      Private account PDFs
                    </span>
                  </div>

                  {loading ? (
                    <p className="text-[16px] text-[var(--muted)] py-6">Loading your orders...</p>
                  ) : orders.length === 0 ? (
                    <div className="py-10 text-center space-y-4">
                      <p className="text-[16px] text-[var(--ink-soft)]">
                        No orders placed yet. Placed orders, Mon–Sat dispatch windows, and private
                        tax invoices will appear here.
                      </p>
                      <LuxButton variant="primary" size="sm" onClick={() => onNavigate('/shop')}>
                        Browse catalogue
                      </LuxButton>
                    </div>
                  ) : (
                    <div className="divide-y divide-[var(--line)]">
                      {orders.map((ord) => (
                        <div
                          key={ord.id}
                          className="py-5 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4"
                        >
                          <div className="space-y-1.5 text-[14px]">
                            <div className="flex flex-wrap items-center gap-2.5">
                              <span className="font-mono text-[15px] font-semibold text-[var(--ink)]">
                                {ord.orderNumber}
                              </span>
                              <span
                                className={`rounded-[var(--r-btn)] border px-2.5 py-0.5 font-mono text-[13px] ${
                                  ord.status === 'delivered' || ord.status === 'confirmed'
                                    ? 'border-[var(--action)]/30 bg-[#e5ede8] text-[var(--action)]'
                                    : 'border-[#8a5a12]/35 bg-[#f7efe0] text-[#8a5a12]'
                                }`}
                              >
                                {ord.status.replace(/_/g, ' ')}
                              </span>
                              {ord.isGiftOrder && (
                                <span className="text-[13px] font-medium text-[var(--action)]">
                                  &middot; Gift order
                                </span>
                              )}
                            </div>
                            <p className="text-[var(--ink-soft)]">
                              {ord.items.length} item(s) &middot; Total{' '}
                              <strong className="font-mono text-[var(--ink)]">
                                {formatInrMinor(ord.payableMinor)}
                              </strong>{' '}
                              &middot; Est. dispatch {formatIstShortDate(ord.estimatedDispatchDateIst)}
                            </p>
                            {ord.shareTrackingLink && (ord.courierName || ord.awbNumber) && (
                              <p className="text-[13px] text-[var(--action)]">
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
                                      className="underline underline-offset-4"
                                    >
                                      Open tracking link
                                    </a>
                                  </>
                                )}
                              </p>
                            )}
                          </div>

                          <div className="flex flex-wrap items-center gap-2 shrink-0">
                            {ord.invoiceNumber && (
                              <LuxButton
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
                                <Download className="h-4 w-4" />
                                <span>Invoice PDF</span>
                              </LuxButton>
                            )}
                            {ord.isGiftOrder && (
                              <LuxButton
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
                                <Gift className="h-4 w-4" />
                                <span>Gift slip</span>
                              </LuxButton>
                            )}
                          </div>
                        </div>
                      ))}
                    </div>
                  )}
                </motion.section>
              )}

              {activeTab === 'addresses' && (
                <motion.div
                  key="tab-addresses"
                  initial={reduced ? false : { opacity: 0, y: 8 }}
                  animate={{ opacity: 1, y: 0 }}
                  exit={reduced ? undefined : { opacity: 0, y: -6 }}
                  transition={{ duration: 0.18 }}
                  className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start"
                >
                  {/* Profile Card */}
                  <section className="lg:col-span-4 ts-card p-6 space-y-5">
                    <div className="flex items-center gap-2 border-b border-[var(--line)] pb-4">
                      <ShieldCheck className="h-4 w-4 text-[var(--action)]" />
                      <h2 className="text-[15px] font-medium text-[var(--ink)]">Account profile</h2>
                    </div>
                    <form onSubmit={handleSaveProfile} className="space-y-4">
                      <div>
                        <label className="block text-[13px] font-medium text-[var(--muted)] mb-1.5">
                          Display name
                        </label>
                        <input
                          type="text"
                          required
                          minLength={2}
                          value={editName}
                          onChange={(e) => setEditName(e.target.value)}
                          className={INPUT_CLASS}
                        />
                      </div>
                      {user.email && (
                        <div>
                          <p className="text-[13px] font-medium text-[var(--muted)]">Email</p>
                          <p className="mt-1 text-[15px] text-[var(--ink-soft)]">{user.email}</p>
                        </div>
                      )}
                      {user.phoneE164 && (
                        <div>
                          <p className="text-[13px] font-medium text-[var(--muted)]">Mobile (+91)</p>
                          <p className="mt-1 font-mono text-[15px] text-[var(--ink-soft)]">
                            {user.phoneE164}
                          </p>
                        </div>
                      )}
                      <LuxButton type="submit" variant="secondary" size="sm" className="w-full">
                        Save display name
                      </LuxButton>
                    </form>
                  </section>

                  {/* Saved India Addresses */}
                  <section className="lg:col-span-8 ts-card p-6 space-y-5">
                    <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[var(--line)] pb-4">
                      <div className="flex items-center gap-2">
                        <MapPin className="h-4 w-4 text-[var(--action)]" />
                        <h2 className="text-[15px] font-medium text-[var(--ink)]">
                          Saved India delivery addresses
                        </h2>
                      </div>
                      <LuxButton
                        variant="secondary"
                        size="sm"
                        onClick={() => setShowAddForm((prev) => !prev)}
                      >
                        <Plus className="h-4 w-4" />
                        <span>{showAddForm ? 'Cancel' : 'Add address'}</span>
                      </LuxButton>
                    </div>

                    {showAddForm && (
                      <form
                        onSubmit={handleAddAddress}
                        className="grid grid-cols-1 sm:grid-cols-2 gap-4 rounded-[var(--r-md)] border border-[var(--line)] bg-[var(--g-main)] p-5"
                      >
                        <input
                          type="text"
                          required
                          value={label}
                          onChange={(e) => setLabel(e.target.value)}
                          placeholder="Label (Home / Temple / Office)"
                          className={FORM_INPUT_CLASS}
                        />
                        <input
                          type="text"
                          required
                          value={recipientName}
                          onChange={(e) => setRecipientName(e.target.value)}
                          placeholder="Recipient full name"
                          className={FORM_INPUT_CLASS}
                        />
                        <input
                          type="tel"
                          required
                          value={phone}
                          onChange={(e) => setPhone(e.target.value)}
                          placeholder="+91 98765 43210"
                          className={`${FORM_INPUT_CLASS} font-mono`}
                        />
                        <div className="space-y-1.5">
                          <input
                            type="text"
                            required
                            maxLength={6}
                            value={pinCode}
                            onChange={(e) =>
                              setPinCode(e.target.value.replace(/\D/g, '').slice(0, 6))
                            }
                            placeholder="6-digit PIN code (e.g. 400001)"
                            className={`${FORM_INPUT_CLASS} font-mono`}
                          />
                          {pinLookupBusy && (
                            <p className="text-[13px] text-[var(--muted)]">
                              Checking India Post PIN directory...
                            </p>
                          )}
                          {pinLookup && (
                            <p
                              className={`text-[13px] font-medium ${
                                pinLookup.serviceable ? 'text-[var(--action)]' : 'text-[#9b2c2c]'
                              }`}
                            >
                              India Post: {pinLookup.city}, {pinLookup.stateName} (
                              {pinLookup.stateCode}) &middot;{' '}
                              {!pinLookup.serviceable
                                ? 'Currently unserviceable'
                                : pinLookup.codAvailable
                                  ? 'Prepaid & COD eligible'
                                  : 'Prepaid-only PIN'}
                            </p>
                          )}
                          {pinLookupError && (
                            <p className="text-[13px] text-[#9b2c2c]">{pinLookupError}</p>
                          )}
                        </div>
                        <input
                          type="text"
                          required
                          value={line1}
                          onChange={(e) => setLine1(e.target.value)}
                          placeholder="House / Flat, Street Address"
                          className={`sm:col-span-2 ${FORM_INPUT_CLASS}`}
                        />
                        <input
                          type="text"
                          value={landmark}
                          onChange={(e) => setLandmark(e.target.value)}
                          placeholder="Nearby landmark (optional)"
                          className={`sm:col-span-2 ${FORM_INPUT_CLASS}`}
                        />
                        <input
                          type="text"
                          required
                          value={city}
                          onChange={(e) => setCity(e.target.value)}
                          placeholder="City (e.g. Mumbai)"
                          className={FORM_INPUT_CLASS}
                        />
                        <input
                          type="text"
                          required
                          maxLength={2}
                          value={stateCode}
                          onChange={(e) => setStateCode(e.target.value.toUpperCase().slice(0, 2))}
                          placeholder="State code (e.g. MH, DL, KA)"
                          className={`${FORM_INPUT_CLASS} font-mono uppercase`}
                        />
                        <div className="sm:col-span-2 flex justify-end pt-1">
                          <LuxButton type="submit" variant="primary" size="sm">
                            Save delivery address
                          </LuxButton>
                        </div>
                      </form>
                    )}

                    {loading ? (
                      <p className="text-[16px] text-[var(--muted)]">Loading your addresses...</p>
                    ) : addresses.length === 0 ? (
                      <p className="text-[16px] text-[var(--ink-soft)] py-4">
                        No saved addresses yet. Add a delivery address with a 6-digit Indian PIN
                        code and landmark.
                      </p>
                    ) : (
                      <ul className="divide-y divide-[var(--line)]">
                        {addresses.map((addr) => (
                          <li key={addr.id} className="py-4 flex items-start justify-between gap-4">
                            <div className="space-y-1 text-[15px]">
                              <div className="flex items-center gap-2.5">
                                <span className="font-medium text-[var(--ink)]">
                                  {addr.recipientName}
                                </span>
                                <span className="font-mono text-[13px] text-[var(--action)]">
                                  {addr.label}
                                </span>
                              </div>
                              <p className="text-[var(--ink-soft)]">{addr.line1}</p>
                              {addr.landmark && (
                                <p className="text-[14px] text-[var(--muted)]">
                                  Landmark: {addr.landmark}
                                </p>
                              )}
                              <p className="text-[var(--ink-soft)]">
                                {addr.city}, {addr.stateCode} &mdash;{' '}
                                <span className="font-mono">{addr.pinCode}</span>
                              </p>
                              <p className="font-mono text-[13px] text-[var(--muted)]">
                                {addr.phoneE164}
                              </p>
                            </div>
                            <button
                              type="button"
                              aria-label={`Delete ${addr.label} address`}
                              onClick={() => void handleDeleteAddress(addr.id)}
                              className="h-10 w-10 inline-flex items-center justify-center rounded-[var(--r-btn)] text-[var(--muted)] hover:text-[#9b2c2c] transition-colors cursor-pointer"
                            >
                              <Trash2 className="h-4 w-4" />
                            </button>
                          </li>
                        ))}
                      </ul>
                    )}
                  </section>
                </motion.div>
              )}

              {activeTab === 'saved' && (
                <motion.div
                  key="tab-saved"
                  initial={reduced ? false : { opacity: 0, y: 8 }}
                  animate={{ opacity: 1, y: 0 }}
                  exit={reduced ? undefined : { opacity: 0, y: -6 }}
                  transition={{ duration: 0.18 }}
                  className="grid grid-cols-1 lg:grid-cols-2 gap-6"
                >
                  <section className="ts-card p-6 space-y-4">
                    <div className="flex items-center justify-between border-b border-[var(--line)] pb-4">
                      <div className="flex items-center gap-2">
                        <Heart className="h-4 w-4 text-[var(--action)]" />
                        <h2 className="font-display text-[24px] font-normal text-[var(--ink)]">
                          Saved wishlist ({wishlistItems.length})
                        </h2>
                      </div>
                      <LuxButton variant="secondary" size="sm" onClick={() => onNavigate('/shop')}>
                        Browse objects
                      </LuxButton>
                    </div>

                    {wishlistItems.length === 0 ? (
                      <p className="text-[16px] text-[var(--ink-soft)] py-6">
                        No saved objects yet. Tap the heart icon on any piece to keep it here for
                        festivals or gifting.
                      </p>
                    ) : (
                      <ul className="divide-y divide-[var(--line)]">
                        {wishlistItems.map((item) => (
                          <li key={item.id} className="py-4 flex items-center gap-4">
                            <img
                              src={resolveCatalogImage(item.imageKey, item.imageUrl)}
                              alt={item.title}
                              className="h-16 w-16 rounded-[var(--r-btn)] object-cover border border-[var(--line)] bg-[var(--g-alt)] shrink-0"
                            />
                            <div className="flex-1 min-w-0">
                              <button
                                type="button"
                                onClick={() => onNavigate(`/product/${item.slug}`)}
                                className="text-[15px] font-medium text-[var(--ink)] hover:text-[var(--action)] text-left truncate block w-full cursor-pointer"
                              >
                                {item.title}
                              </button>
                              <p className="mt-0.5 font-mono text-[13px] text-[var(--muted)]">
                                {formatInrMinor(item.mrpMinor)} &middot; {item.primaryVariantLabel}
                              </p>
                            </div>
                            <div className="flex items-center gap-2 shrink-0">
                              {onAddSkuToBag && (
                                <LuxButton
                                  variant="secondary"
                                  size="sm"
                                  onClick={() => onAddSkuToBag(item.primarySku, item.primaryVariantId)}
                                >
                                  <ShoppingBag className="h-4 w-4" />
                                  <span>Add</span>
                                </LuxButton>
                              )}
                              <button
                                type="button"
                                aria-label={`Remove ${item.title} from wishlist`}
                                onClick={() => void handleRemoveWishlist(item.productId)}
                                className="h-10 w-10 inline-flex items-center justify-center rounded-[var(--r-btn)] text-[var(--muted)] hover:text-[#9b2c2c] cursor-pointer"
                              >
                                <Trash2 className="h-4 w-4" />
                              </button>
                            </div>
                          </li>
                        ))}
                      </ul>
                    )}
                  </section>

                  <section className="ts-card p-6 space-y-4">
                    <div className="flex items-center gap-2 border-b border-[var(--line)] pb-4">
                      <RotateCcw className="h-4 w-4 text-[var(--action)]" />
                      <h2 className="font-display text-[24px] font-normal text-[var(--ink)]">
                        Buy again ({buyAgainItems.length})
                      </h2>
                    </div>

                    {buyAgainItems.length === 0 ? (
                      <p className="text-[16px] text-[var(--ink-soft)] py-6">
                        Previously delivered pieces will appear here for one-click replenishment.
                      </p>
                    ) : (
                      <ul className="divide-y divide-[var(--line)]">
                        {buyAgainItems.map((item) => (
                          <li key={item.variantId} className="py-4 flex items-center gap-4">
                            <img
                              src={resolveCatalogImage(item.imageKey, item.imageUrl)}
                              alt={item.title}
                              className="h-16 w-16 rounded-[var(--r-btn)] object-cover border border-[var(--line)] bg-[var(--g-alt)] shrink-0"
                            />
                            <div className="flex-1 min-w-0">
                              <p className="text-[15px] font-medium text-[var(--ink)] truncate">
                                {item.title}
                              </p>
                              <p className="mt-0.5 font-mono text-[13px] text-[var(--muted)]">
                                {formatInrMinor(item.currentMrpMinor)} &middot; Ordered{' '}
                                {item.timesPurchased}&times;
                              </p>
                            </div>
                            {onAddSkuToBag && (
                              <LuxButton
                                variant="primary"
                                size="sm"
                                onClick={() => onAddSkuToBag(item.sku, item.variantId)}
                              >
                                Reorder
                              </LuxButton>
                            )}
                          </li>
                        ))}
                      </ul>
                    )}
                  </section>
                </motion.div>
              )}

              {activeTab === 'support' && (
                <motion.div
                  key="tab-support"
                  initial={reduced ? false : { opacity: 0, y: 8 }}
                  animate={{ opacity: 1, y: 0 }}
                  exit={reduced ? undefined : { opacity: 0, y: -6 }}
                  transition={{ duration: 0.18 }}
                >
                  <AccountSupportSection token={token} orders={orders} />
                </motion.div>
              )}

              {activeTab === 'privacy' && (
                <motion.section
                  key="tab-privacy"
                  initial={reduced ? false : { opacity: 0, y: 8 }}
                  animate={{ opacity: 1, y: 0 }}
                  exit={reduced ? undefined : { opacity: 0, y: -6 }}
                  transition={{ duration: 0.18 }}
                  className="ts-card p-6 sm:p-8 space-y-5"
                >
                  <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2 border-b border-[var(--line)] pb-4">
                    <div className="flex items-center gap-2.5">
                      <Bell className="h-4 w-4 text-[var(--action)]" />
                      <h2 className="font-display text-[24px] font-normal text-[var(--ink)]">
                        Communication &amp; privacy consents (DPDP)
                      </h2>
                    </div>
                    <span className="font-mono text-[13px] text-[var(--action)]">
                      Opt-in consent log
                    </span>
                  </div>

                  <p className="text-[15px] leading-[1.6] text-[var(--ink-soft)]">
                    Transactional order confirmations, Mon&ndash;Sat dispatch notices, and GST/Bill
                    of Supply invoices remain active for legal compliance. Choose optional channels
                    below — every update is logged with a timestamp.
                  </p>

                  <div className="rounded-[var(--r-md)] overflow-hidden divide-y divide-[var(--line)] border border-[var(--line)]">
                    <div className="flex items-start justify-between gap-4 bg-[var(--g-main)] px-5 py-4">
                      <div>
                        <p className="text-[15px] font-medium text-[var(--ink)]">
                          Transactional order &amp; invoice emails
                        </p>
                        <p className="mt-1 text-[14px] text-[var(--muted)]">
                          Required for order confirmation, backorder dispatch updates, and
                          sequential PDF invoices.
                        </p>
                      </div>
                      <span className="font-mono text-[13px] font-medium text-[var(--action)] shrink-0">
                        Always active
                      </span>
                    </div>

                    {(
                      [
                        {
                          key: 'whatsappUtility' as const,
                          label: 'WhatsApp utility updates',
                          desc: 'Order confirmation, dispatch milestones, and workshop restock notices on WhatsApp.',
                        },
                        {
                          key: 'emailPromotional' as const,
                          label: 'Email festival releases',
                          desc: 'Seasonal brass and Rudraksha foundry releases ahead of major festivals.',
                        },
                        {
                          key: 'whatsappPromotional' as const,
                          label: 'WhatsApp offers & releases',
                          desc: 'Occasional festival collection highlights on WhatsApp (never daily messages).',
                        },
                        {
                          key: 'analyticsCookies' as const,
                          label: 'Privacy-respecting analytics cookies',
                          desc: 'Helps improve page load speed and catalogue search without third-party ad trackers.',
                        },
                      ] as const
                    ).map((item) => {
                      const checked = Boolean(consent?.[item.key]);
                      const isBusy = savingConsentKey === item.key;
                      return (
                        <label
                          key={item.key}
                          className="flex items-start justify-between gap-4 px-5 py-4 hover:bg-[var(--g-main)]/70 transition-colors cursor-pointer"
                        >
                          <div className="space-y-1">
                            <span className="block text-[15px] font-medium text-[var(--ink)]">
                              {item.label}
                            </span>
                            <span className="block text-[14px] text-[var(--muted)]">
                              {item.desc}
                            </span>
                          </div>
                          <input
                            type="checkbox"
                            checked={checked}
                            disabled={isBusy || !consent}
                            aria-label={item.label}
                            onChange={(e) => void handleToggleConsent(item.key, e.target.checked)}
                            className="mt-1 h-4 w-4 accent-[var(--action)] cursor-pointer shrink-0"
                          />
                        </label>
                      );
                    })}
                  </div>

                  {consentAudit.length > 0 && (
                    <div className="pt-2">
                      <p className="text-[13px] font-medium text-[var(--muted)]">
                        Recent consent changes ({consentAudit.length})
                      </p>
                      <ul className="mt-2.5 space-y-1.5 text-[13px] text-[var(--muted)]">
                        {consentAudit.slice(0, 4).map((entry) => (
                          <li key={entry.id} className="font-mono">
                            {entry.recordedAt.slice(0, 19).replace('T', ' ')} &middot;{' '}
                            {entry.channelKey}: {entry.previousValue ? 'ON' : 'OFF'} &rarr;{' '}
                            {entry.newValue ? 'ON' : 'OFF'}
                          </li>
                        ))}
                      </ul>
                    </div>
                  )}
                </motion.section>
              )}
            </AnimatePresence>
          </>
        )}
      </main>
    </div>
  );
}

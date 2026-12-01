/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import { useCallback, useEffect, useRef, useState } from 'react';
import { parseAppRoute, type AppRoute } from './lib/format-inr.ts';
import { authApi, type AuthSessionUser } from './lib/auth-client.ts';
import { commerceApi } from './lib/commerce-client.ts';
import { resolveCatalogImage } from './lib/catalog-client.ts';
import type { SeedProduct, SeedVariant } from './data/seed-catalog-preview.ts';
import type { CartSummaryDto } from './services/commerce-store.ts';
import { StorefrontShell, type BagLineItem } from './components/storefront/StorefrontShell.tsx';
import { CheckoutView } from './components/storefront/CheckoutView.tsx';
import { AdminShell } from './components/admin/AdminShell.tsx';
import { AdminAuthGate } from './components/admin/AdminAuthGate.tsx';
import { AccountView } from './components/auth/AccountView.tsx';
import { CustomerAuthModal } from './components/auth/CustomerAuthModal.tsx';
import { DownloadsView } from './components/dev/DownloadsView.tsx';

function getCurrentRoute(): AppRoute {
  if (typeof window === 'undefined') {
    return { view: 'storefront-home' };
  }
  return parseAppRoute(window.location.pathname, window.location.search);
}

function mapCartToBagLines(cart: CartSummaryDto | null): BagLineItem[] {
  if (!cart) return [];
  return cart.items.map((item) => ({
    cartItemId: item.id,
    itemType: item.itemType,
    productId: item.productId,
    productSlug: item.productSlug,
    productTitle: item.title,
    categoryName: item.categoryName,
    image: resolveCatalogImage(item.imageKey, item.imageUrl),
    variantId: item.variantId ?? item.bundleId ?? item.id,
    variantLabel: item.variantLabel,
    sku: item.sku,
    unitPriceMinor: item.unitPriceMinor,
    stockState:
      item.stockState === 'backorder'
        ? 'backorderable'
        : item.stockState === 'out_of_stock'
          ? 'out_of_stock'
          : 'in_stock',
    quantity: item.quantity,
  }));
}

export default function App() {
  const [route, setRoute] = useState<AppRoute>(() => getCurrentRoute());
  const [cart, setCart] = useState<CartSummaryDto | null>(null);
  const [bagOpen, setBagOpen] = useState(false);

  // Strictly in-memory session & guest cart tokens (never written to localStorage or sessionStorage)
  const [authToken, setAuthToken] = useState<string | null>(null);
  const [authUser, setAuthUser] = useState<AuthSessionUser | null>(null);
  const [authModalOpen, setAuthModalOpen] = useState(false);
  const guestTokenRef = useRef<string | null>(null);

  const [wishlistProductKeys, setWishlistProductKeys] = useState<Set<string>>(() => new Set());

  const applyCartSnapshot = useCallback((next: CartSummaryDto) => {
    if (next.guestToken) {
      guestTokenRef.current = next.guestToken;
    }
    setCart(next);
  }, []);

  const refreshCart = useCallback(() => {
    void commerceApi
      .getCart({ token: authToken, guestToken: guestTokenRef.current })
      .then((res) => applyCartSnapshot(res))
      .catch(() => undefined);
  }, [authToken, applyCartSnapshot]);

  // Load initial persistent server cart (guest or customer)
  useEffect(() => {
    let active = true;
    commerceApi
      .getCart({ token: authToken, guestToken: guestTokenRef.current })
      .then((res) => {
        if (active) applyCartSnapshot(res);
      })
      .catch(() => undefined);
    return () => {
      active = false;
    };
  }, [authToken, applyCartSnapshot]);

  // Load wishlist when signed in
  useEffect(() => {
    if (!authToken) {
      setWishlistProductKeys(new Set());
      return;
    }
    let active = true;
    commerceApi
      .listWishlist(authToken)
      .then((res) => {
        if (!active) return;
        const keys = new Set<string>();
        for (const item of res.items) {
          keys.add(item.productId);
          keys.add(item.slug);
        }
        setWishlistProductKeys(keys);
      })
      .catch(() => undefined);
    return () => {
      active = false;
    };
  }, [authToken]);

  useEffect(() => {
    const handlePopState = () => {
      setRoute(getCurrentRoute());
      window.scrollTo({ top: 0, behavior: 'instant' });
    };
    window.addEventListener('popstate', handlePopState);
    return () => window.removeEventListener('popstate', handlePopState);
  }, []);

  const navigate = useCallback((targetPath: string) => {
    if (typeof window !== 'undefined') {
      const url = new URL(targetPath, window.location.origin);
      window.history.pushState({}, '', `${url.pathname}${url.search}`);
      setRoute(parseAppRoute(url.pathname, url.search));
      window.scrollTo({ top: 0, behavior: 'instant' });
    }
  }, []);

  const handleSessionChange = useCallback(
    (token: string | null, user: AuthSessionUser | null) => {
      setAuthToken(token);
      setAuthUser(user);

      // Auto-merge guest cart into customer persistent cart upon sign-in
      if (token && user && user.role === 'customer' && guestTokenRef.current) {
        const gToken = guestTokenRef.current;
        guestTokenRef.current = null;
        commerceApi
          .mergeGuestCart(token, gToken)
          .then((res) => applyCartSnapshot(res.cart))
          .catch(() => undefined);
      }
    },
    [applyCartSnapshot],
  );

  const handleSignOut = useCallback(async () => {
    if (authToken) {
      await authApi.logout(authToken).catch(() => undefined);
    }
    setAuthToken(null);
    setAuthUser(null);
    setWishlistProductKeys(new Set());
  }, [authToken]);

  const handleUserUpdated = useCallback((patch: Partial<AuthSessionUser>) => {
    setAuthUser((prev) => (prev ? { ...prev, ...patch } : prev));
  }, []);

  const handleAddToBag = useCallback(
    (product: SeedProduct, variant: SeedVariant, quantity: number) => {
      void commerceApi
        .addCartItem(
          { token: authToken, guestToken: guestTokenRef.current },
          {
            itemType: 'variant',
            variantId: variant.id,
            sku: variant.sku,
            quantity,
          },
        )
        .then((nextCart) => {
          applyCartSnapshot(nextCart);
          setBagOpen(true);
        })
        .catch(() => {
          // Non-fatal fallback: open bag if catalog item could not be added
          setBagOpen(true);
        });
    },
    [authToken, applyCartSnapshot],
  );

  const handleAddBundleToBag = useCallback(
    (bundleId: string) => {
      void commerceApi
        .addCartItem(
          { token: authToken, guestToken: guestTokenRef.current },
          { itemType: 'bundle', bundleId, quantity: 1 },
        )
        .then((nextCart) => {
          applyCartSnapshot(nextCart);
          setBagOpen(true);
        })
        .catch(() => undefined);
    },
    [authToken, applyCartSnapshot],
  );

  const handleAddSkuToBag = useCallback(
    (sku: string, variantId?: string) => {
      void commerceApi
        .addCartItem(
          { token: authToken, guestToken: guestTokenRef.current },
          { itemType: 'variant', variantId, sku, quantity: 1 },
        )
        .then((nextCart) => {
          applyCartSnapshot(nextCart);
          setBagOpen(true);
        })
        .catch(() => undefined);
    },
    [authToken, applyCartSnapshot],
  );

  const handleUpdateBagQty = useCallback(
    (cartItemId: string, delta: number) => {
      const currentLine = cart?.items.find((i) => i.id === cartItemId);
      if (!currentLine) return;
      const nextQty = Math.max(0, currentLine.quantity + delta);
      void commerceApi
        .updateCartItemQuantity(
          { token: authToken, guestToken: guestTokenRef.current },
          cartItemId,
          nextQty,
        )
        .then(applyCartSnapshot)
        .catch(() => undefined);
    },
    [authToken, cart, applyCartSnapshot],
  );

  const handleRemoveBagItem = useCallback(
    (cartItemId: string) => {
      void commerceApi
        .removeCartItem({ token: authToken, guestToken: guestTokenRef.current }, cartItemId)
        .then(applyCartSnapshot)
        .catch(() => undefined);
    },
    [authToken, applyCartSnapshot],
  );

  const handleApplyCoupon = useCallback(
    async (code: string | null) => {
      const next = await commerceApi.applyCoupon(
        { token: authToken, guestToken: guestTokenRef.current },
        code,
      );
      applyCartSnapshot(next);
    },
    [authToken, applyCartSnapshot],
  );

  const handleToggleWishlist = useCallback(
    (productIdOrSlug: string) => {
      if (!authToken || !authUser) {
        setAuthModalOpen(true);
        return;
      }
      void commerceApi
        .toggleWishlist(authToken, productIdOrSlug)
        .then((res) => {
          const keys = new Set<string>();
          for (const item of res.items) {
            keys.add(item.productId);
            keys.add(item.slug);
          }
          setWishlistProductKeys(keys);
        })
        .catch(() => undefined);
    },
    [authToken, authUser],
  );

  const bagItems = mapCartToBagLines(cart);

  if (route.view === 'admin') {
    return (
      <AdminAuthGate
        token={authToken}
        user={authUser}
        onSessionChange={handleSessionChange}
        onNavigate={navigate}
      >
        {authUser && authToken && (
          <AdminShell
            activeModuleSlug={route.moduleSlug}
            ownerUser={authUser}
            authToken={authToken}
            onSignOut={handleSignOut}
            onNavigate={navigate}
          />
        )}
      </AdminAuthGate>
    );
  }

  if (route.view === 'downloads') {
    return <DownloadsView onNavigate={navigate} />;
  }

  if (route.view === 'checkout') {
    return (
      <>
        <CheckoutView
          cart={cart}
          authToken={authToken}
          authUser={authUser}
          guestCartToken={guestTokenRef.current}
          onOpenAuthModal={() => setAuthModalOpen(true)}
          onOrderCompleted={refreshCart}
          onNavigate={navigate}
        />
        <CustomerAuthModal
          open={authModalOpen}
          onClose={() => setAuthModalOpen(false)}
          onAuthenticated={handleSessionChange}
        />
      </>
    );
  }

  if (route.view === 'account') {
    return (
      <>
        <AccountView
          token={authToken}
          user={authUser}
          onOpenAuthModal={() => setAuthModalOpen(true)}
          onSignOut={handleSignOut}
          onUserUpdated={handleUserUpdated}
          onAddSkuToBag={(sku, variantId) => {
            handleAddSkuToBag(sku, variantId);
            navigate('/shop');
          }}
          onNavigate={navigate}
        />
        <CustomerAuthModal
          open={authModalOpen}
          onClose={() => setAuthModalOpen(false)}
          onAuthenticated={handleSessionChange}
        />
      </>
    );
  }

  return (
    <>
      <StorefrontShell
        route={route}
        cart={cart}
        bagItems={bagItems}
        bagOpen={bagOpen}
        authToken={authToken}
        currentUser={authUser}
        wishlistKeys={wishlistProductKeys}
        onOpenAuthModal={() => setAuthModalOpen(true)}
        onSetBagOpen={setBagOpen}
        onAddToBag={handleAddToBag}
        onAddBundleToBag={handleAddBundleToBag}
        onUpdateBagQty={handleUpdateBagQty}
        onRemoveBagItem={handleRemoveBagItem}
        onApplyCoupon={handleApplyCoupon}
        onToggleWishlist={handleToggleWishlist}
        onNavigate={navigate}
      />
      <CustomerAuthModal
        open={authModalOpen}
        onClose={() => setAuthModalOpen(false)}
        onAuthenticated={handleSessionChange}
      />
    </>
  );
}

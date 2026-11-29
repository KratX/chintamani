/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import { useCallback, useEffect, useState } from 'react';
import { parseAppRoute, type AppRoute } from './lib/format-inr.ts';
import { authApi, type AuthSessionUser } from './lib/auth-client.ts';
import type { SeedProduct, SeedVariant } from './data/seed-catalog-preview.ts';
import { StorefrontShell, type BagLineItem } from './components/storefront/StorefrontShell.tsx';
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

export default function App() {
  const [route, setRoute] = useState<AppRoute>(() => getCurrentRoute());
  const [bagItems, setBagItems] = useState<BagLineItem[]>([]);
  const [bagOpen, setBagOpen] = useState(false);

  // Strictly in-memory session state (never written to localStorage or sessionStorage)
  const [authToken, setAuthToken] = useState<string | null>(null);
  const [authUser, setAuthUser] = useState<AuthSessionUser | null>(null);
  const [authModalOpen, setAuthModalOpen] = useState(false);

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
    },
    [],
  );

  const handleSignOut = useCallback(async () => {
    if (authToken) {
      await authApi.logout(authToken).catch(() => undefined);
    }
    setAuthToken(null);
    setAuthUser(null);
  }, [authToken]);

  const handleUserUpdated = useCallback((patch: Partial<AuthSessionUser>) => {
    setAuthUser((prev) => (prev ? { ...prev, ...patch } : prev));
  }, []);

  const handleAddToBag = useCallback(
    (product: SeedProduct, variant: SeedVariant, quantity: number) => {
      setBagItems((prev) => {
        const existing = prev.find((item) => item.variantId === variant.id);
        if (existing) {
          return prev.map((item) =>
            item.variantId === variant.id
              ? { ...item, quantity: Math.min(20, item.quantity + quantity) }
              : item,
          );
        }
        return [
          ...prev,
          {
            productId: product.id,
            productSlug: product.slug,
            productTitle: product.title,
            categoryName: product.categoryName,
            image: product.image,
            variantId: variant.id,
            variantLabel: variant.label,
            sku: variant.sku,
            unitPriceMinor: variant.mrpMinor,
            stockState: variant.stockState,
            quantity,
          },
        ];
      });
      setBagOpen(true);
    },
    [],
  );

  const handleUpdateBagQty = useCallback((variantId: string, delta: number) => {
    setBagItems((prev) =>
      prev
        .map((item) =>
          item.variantId === variantId
            ? { ...item, quantity: item.quantity + delta }
            : item,
        )
        .filter((item) => item.quantity > 0),
    );
  }, []);

  const handleRemoveBagItem = useCallback((variantId: string) => {
    setBagItems((prev) => prev.filter((item) => item.variantId !== variantId));
  }, []);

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

  if (route.view === 'account') {
    return (
      <>
        <AccountView
          token={authToken}
          user={authUser}
          onOpenAuthModal={() => setAuthModalOpen(true)}
          onSignOut={handleSignOut}
          onUserUpdated={handleUserUpdated}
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
        bagItems={bagItems}
        bagOpen={bagOpen}
        currentUser={authUser}
        onOpenAuthModal={() => setAuthModalOpen(true)}
        onSetBagOpen={setBagOpen}
        onAddToBag={handleAddToBag}
        onUpdateBagQty={handleUpdateBagQty}
        onRemoveBagItem={handleRemoveBagItem}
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

import { useCallback, useEffect, useState, type FormEvent } from 'react';
import { Download, FileText, RefreshCw, ShieldCheck } from 'lucide-react';
import { ApiClientError } from '../../lib/auth-client.ts';
import { formatInrMinor } from '../../lib/format-inr.ts';
import { downloadOrderPdfDocument, orderApi } from '../../lib/order-client.ts';
import type { GstStoreProfileDto, OrderDocumentRecord } from '../../services/order-store.ts';
import { Button, StatusIndicator } from '../ui/Primitives.tsx';

export interface AdminGstInvoicesWorkspaceProps {
  authToken: string;
}

export function AdminGstInvoicesWorkspace({ authToken }: AdminGstInvoicesWorkspaceProps) {
  const [profile, setProfile] = useState<GstStoreProfileDto | null>(null);
  const [documents, setDocuments] = useState<OrderDocumentRecord[]>([]);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [noticeMsg, setNoticeMsg] = useState<string | null>(null);

  // Form fields
  const [gstEnabled, setGstEnabled] = useState(false);
  const [legalBusinessName, setLegalBusinessName] = useState('CHINTAMANI Sacred Craft');
  const [gstin, setGstin] = useState('');
  const [sellerStateCode, setSellerStateCode] = useState('27');
  const [registeredAddress, setRegisteredAddress] = useState('');
  const [accountantSignOffConfirmed, setAccountantSignOffConfirmed] = useState(false);

  const loadOverview = useCallback(async () => {
    setLoading(true);
    setErrorMsg(null);
    try {
      const data = await orderApi.getAdminGstOverview(authToken);
      setProfile(data.profile);
      setDocuments(data.documents);
      setGstEnabled(data.profile.gstEnabled);
      setLegalBusinessName(data.profile.legalBusinessName);
      setGstin(data.profile.gstin ?? '');
      setSellerStateCode(data.profile.sellerStateCode);
      setRegisteredAddress(data.profile.registeredAddress);
      setAccountantSignOffConfirmed(Boolean(data.profile.accountantSignedOffAt));
    } catch (err) {
      setErrorMsg(err instanceof ApiClientError ? err.message : 'Unable to load GST profile.');
    } finally {
      setLoading(false);
    }
  }, [authToken]);

  useEffect(() => {
    void loadOverview();
  }, [loadOverview]);

  const handleSaveProfile = async (e: FormEvent) => {
    e.preventDefault();
    setSaving(true);
    setErrorMsg(null);
    setNoticeMsg(null);
    try {
      const { profile: updated } = await orderApi.updateAdminGstProfile(authToken, {
        gstEnabled,
        legalBusinessName: legalBusinessName.trim(),
        gstin: gstin.trim() ? gstin.trim().toUpperCase() : null,
        sellerStateCode: sellerStateCode.trim(),
        registeredAddress: registeredAddress.trim(),
        accountantSignOffConfirmed,
      });
      setProfile(updated);
      setNoticeMsg(
        updated.gstEnabled
          ? `GST Tax Invoicing ENABLED for GSTIN ${updated.gstin} (State ${updated.sellerStateCode}).`
          : 'GST profile saved. Store remains in Bill of Supply (GST OFF) mode.',
      );
    } catch (err) {
      setErrorMsg(err instanceof ApiClientError ? err.message : 'Failed to update GST profile.');
    } finally {
      setSaving(false);
    }
  };

  const handleIssueCreditNote = async (orderNumber: string) => {
    setErrorMsg(null);
    setNoticeMsg(null);
    try {
      const { document } = await orderApi.issueAdminCreditNote(authToken, orderNumber);
      setNoticeMsg(`Issued sequential Credit Note ${document.documentNumber} for ${orderNumber}.`);
      await loadOverview();
    } catch (err) {
      setErrorMsg(err instanceof ApiClientError ? err.message : 'Unable to issue credit note.');
    }
  };

  const handleDownloadPdf = async (orderNumber: string, docType: 'invoice' | 'credit_note') => {
    setErrorMsg(null);
    try {
      await downloadOrderPdfDocument({ orderNumber, docType, token: authToken });
    } catch (err) {
      setErrorMsg(err instanceof ApiClientError ? err.message : 'Unable to download PDF.');
    }
  };

  const creditNotesByOrder = new Set(
    documents.filter((d) => d.documentType === 'credit_note').map((d) => d.orderNumber),
  );

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-end sm:justify-between gap-3 border-b border-[#DFD6C7] pb-5">
        <div>
          <p className="text-[11px] font-semibold uppercase tracking-[0.2em] text-[#9A6B2F]">
            Commerce &amp; Finance &middot; Stage 7 Live
          </p>
          <h1 className="mt-1.5 font-display text-3xl font-semibold text-[#1C1714]">
            GST Configuration, Tax Invoices &amp; Credit Notes
          </h1>
        </div>
        <div className="flex items-center gap-2.5">
          <StatusIndicator
            tone={profile?.gstEnabled ? 'nominal' : 'warning'}
            label={profile?.gstEnabled ? `GST ON · ${profile.gstin}` : 'GST OFF · Bill of Supply'}
          />
          <Button variant="secondary" size="sm" onClick={() => void loadOverview()}>
            <RefreshCw className="h-3.5 w-3.5" />
            <span>Refresh</span>
          </Button>
        </div>
      </div>

      {errorMsg && (
        <div className="border border-[#DC2626] bg-[#FEF2F2] px-4 py-3 text-xs text-[#991B1B]">
          {errorMsg}
        </div>
      )}
      {noticeMsg && (
        <div className="border border-[#2D5A3D] bg-[#F4F8F5] px-4 py-3 text-xs text-[#2D5A3D]">
          {noticeMsg}
        </div>
      )}

      {/* Configurable GST Profile */}
      <section className="border border-[#DFD6C7] bg-white p-5 sm:p-6 space-y-4">
        <div className="flex items-center gap-2 border-b border-[#E6DDD0] pb-3">
          <ShieldCheck className="h-4 w-4 text-[#9A6B2F]" />
          <h2 className="text-sm font-semibold text-[#1C1714]">
            Store GST Profile (Locked OFF until GSTIN + Accountant Sign-off)
          </h2>
        </div>

        {loading ? (
          <p className="text-xs text-[#5A4F47]">Loading GST settings...</p>
        ) : (
          <form onSubmit={handleSaveProfile} className="space-y-4 text-xs">
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3.5">
              <label className="space-y-1">
                <span className="font-medium text-[#3E352F]">Legal Business Name</span>
                <input
                  type="text"
                  required
                  value={legalBusinessName}
                  onChange={(e) => setLegalBusinessName(e.target.value)}
                  className="w-full rounded-[2px] border border-[#DFD6C7] bg-[#FAF7F2] px-3 py-2 text-[#1C1714]"
                />
              </label>
              <label className="space-y-1">
                <span className="font-medium text-[#3E352F]">15-Char GSTIN (e.g. 27ABCDE1234F1Z5)</span>
                <input
                  type="text"
                  maxLength={15}
                  value={gstin}
                  onChange={(e) => setGstin(e.target.value.toUpperCase())}
                  placeholder="27ABCDE1234F1Z5"
                  className="w-full rounded-[2px] border border-[#DFD6C7] bg-[#FAF7F2] px-3 py-2 font-mono uppercase text-[#1C1714]"
                />
              </label>
              <label className="space-y-1">
                <span className="font-medium text-[#3E352F]">Seller GST State Code (2-Digit)</span>
                <input
                  type="text"
                  maxLength={2}
                  required
                  value={sellerStateCode}
                  onChange={(e) => setSellerStateCode(e.target.value.replace(/\D/g, '').slice(0, 2))}
                  placeholder="27"
                  className="w-full rounded-[2px] border border-[#DFD6C7] bg-[#FAF7F2] px-3 py-2 font-mono text-[#1C1714]"
                />
              </label>
            </div>

            <label className="block space-y-1">
              <span className="font-medium text-[#3E352F]">Registered Business Address</span>
              <input
                type="text"
                required
                value={registeredAddress}
                onChange={(e) => setRegisteredAddress(e.target.value)}
                className="w-full rounded-[2px] border border-[#DFD6C7] bg-[#FAF7F2] px-3 py-2 text-[#1C1714]"
              />
            </label>

            <div className="space-y-2 border-t border-[#E6DDD0] pt-3">
              <label className="flex items-center gap-2 cursor-pointer">
                <input
                  type="checkbox"
                  checked={accountantSignOffConfirmed}
                  onChange={(e) => setAccountantSignOffConfirmed(e.target.checked)}
                  className="h-4 w-4 accent-[#7C2D12]"
                />
                <span className="text-[#1C1714]">
                  I confirm our Chartered Accountant has verified our GSTIN, HSN codes, and state
                  tax rules.
                </span>
              </label>

              <label className="flex items-center gap-2 cursor-pointer">
                <input
                  type="checkbox"
                  checked={gstEnabled}
                  onChange={(e) => setGstEnabled(e.target.checked)}
                  className="h-4 w-4 accent-[#7C2D12]"
                />
                <span className="font-semibold text-[#7C2D12]">
                  Enable Tax-Inclusive GST Back-Calculation (CGST+SGST Intra-State / IGST Inter-State)
                </span>
              </label>
            </div>

            <Button type="submit" variant="primary" size="sm" disabled={saving}>
              {saving ? 'Saving GST Profile...' : 'Save GST Configuration'}
            </Button>
          </form>
        )}
      </section>

      {/* Sequential Invoices & Credit Notes Table */}
      <section className="border border-[#DFD6C7] bg-white overflow-hidden">
        <div className="flex items-center gap-2 border-b border-[#E6DDD0] px-5 py-4">
          <FileText className="h-4 w-4 text-[#9A6B2F]" />
          <h2 className="text-sm font-semibold text-[#1C1714]">
            Sequential Invoices &amp; Credit Notes ({documents.length})
          </h2>
        </div>

        {documents.length === 0 ? (
          <p className="p-6 text-center text-xs text-[#5A4F47]">
            No invoices issued yet. Confirmed orders automatically receive sequential invoice numbers.
          </p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse text-xs">
              <thead>
                <tr className="border-b border-[#DFD6C7] bg-[#FAF7F2] text-[11px] font-semibold uppercase tracking-[0.12em] text-[#5A4F47]">
                  <th className="py-2.5 px-5">Document No.</th>
                  <th className="py-2.5 px-4">Order</th>
                  <th className="py-2.5 px-4">Supply Type</th>
                  <th className="py-2.5 px-4 text-right">Total / Tax</th>
                  <th className="py-2.5 px-5 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#E6DDD0]">
                {documents.map((doc) => (
                  <tr key={doc.id} className="hover:bg-[#FAF7F2]">
                    <td className="py-3 px-5">
                      <p className="font-mono font-semibold text-[#1C1714]">{doc.documentNumber}</p>
                      <p className="text-[11px] text-[#5A4F47]">
                        {doc.documentType === 'credit_note'
                          ? `Credit Note (Ref: ${doc.originalInvoiceNumber ?? '—'})`
                          : doc.gstEnabledAtIssue
                            ? 'Tax Invoice (GST)'
                            : 'Bill of Supply'}
                      </p>
                    </td>
                    <td className="py-3 px-4 font-mono text-[#3E352F]">{doc.orderNumber}</td>
                    <td className="py-3 px-4 text-[#3E352F]">{doc.supplyType.replace(/_/g, ' ')}</td>
                    <td className="py-3 px-4 text-right font-mono tabular-nums">
                      <p className="font-medium text-[#1C1714]">{formatInrMinor(doc.totalMinor)}</p>
                      <p className="text-[11px] text-[#5A4F47]">
                        Tax: {formatInrMinor(doc.totalTaxMinor)}
                      </p>
                    </td>
                    <td className="py-3 px-5 text-right space-x-2 whitespace-nowrap">
                      <Button
                        variant="secondary"
                        size="sm"
                        onClick={() => void handleDownloadPdf(doc.orderNumber, doc.documentType)}
                      >
                        <Download className="h-3.5 w-3.5" />
                        <span>PDF</span>
                      </Button>
                      {doc.documentType === 'invoice' && !creditNotesByOrder.has(doc.orderNumber) && (
                        <Button
                          variant="secondary"
                          size="sm"
                          onClick={() => void handleIssueCreditNote(doc.orderNumber)}
                        >
                          Issue Credit Note
                        </Button>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </div>
  );
}

import React, { useMemo, useState } from 'react';
import { motion } from 'framer-motion';
import {
  AlertTriangle,
  CheckCircle2,
  CreditCard,
  FileCheck2,
  Receipt,
  ShieldAlert,
} from 'lucide-react';
import { SWISS_TAP_TRANSITION, SwissGrid, SwissItem } from '../../components/SwissMotion';
import { useAcademic } from '../../context/AcademicContext';
import { formatCurrencyCents } from '../../utils/metrics';

export function StudentFinancials() {
  const { currentUser, invoices, holds, terms, payInvoice } = useAcademic();
  const [payingId, setPayingId] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);

  const studentInvoices = useMemo(() => {
    if (!currentUser) return [];
    return invoices
      .filter((inv) => inv.studentId === currentUser.id)
      .sort((a, b) => b.issuedAt.localeCompare(a.issuedAt));
  }, [invoices, currentUser]);

  const studentHolds = useMemo(() => {
    if (!currentUser) return [];
    return holds.filter((h) => h.studentId === currentUser.id);
  }, [holds, currentUser]);

  const activeHolds = useMemo(() => studentHolds.filter((h) => h.active), [studentHolds]);

  const ledgerSummary = useMemo(() => {
    let grossCharges = 0;
    let creditsAndPayments = 0;
    let totalDue = 0;

    for (const inv of studentInvoices) {
      if (inv.amountCents > 0) {
        grossCharges += inv.amountCents;
        if (inv.status === 'due') {
          totalDue += inv.amountCents;
        } else if (inv.status === 'paid') {
          creditsAndPayments += inv.amountCents;
        }
      } else {
        creditsAndPayments += Math.abs(inv.amountCents);
      }
    }

    const netBalance = Math.max(0, grossCharges - creditsAndPayments);
    return { grossCharges, creditsAndPayments, netBalance, totalDue };
  }, [studentInvoices]);

  if (!currentUser) return null;

  const handlePay = async (invoiceId: string) => {
    setPayingId(invoiceId);
    setFeedback(null);
    const res = await payInvoice(invoiceId);
    setPayingId(null);
    if (res.ok) {
      setFeedback({ type: 'ok', text: res.message ?? 'Payment recorded.' });
    } else {
      setFeedback({ type: 'err', text: res.error ?? 'Payment failed.' });
    }
  };

  return (
    <div className="space-y-8">
      {/* Page Header */}
      <div className="border-b border-[#E5E5E5] pb-5 dark:border-[#262626]">
        <h1 className="font-display text-3xl font-semibold tracking-tight text-[#0A0A0A] dark:text-[#FAFAFA]">
          Billing, Ledger &amp; Holds
        </h1>
        <p className="mt-1 text-sm text-[#737373] dark:text-[#A3A3A3]">
          Itemized tuition assessments, scholarships, instant receipt generation, and institutional clearance status.
        </p>
      </div>

      {feedback && (
        <div
          role={feedback.type === 'err' ? 'alert' : 'status'}
          className={`flex items-center gap-2 rounded-lg border px-4 py-3 text-xs ${
            feedback.type === 'ok'
              ? 'border-[#16A34A]/30 bg-[#16A34A]/5 text-[#16A34A] dark:text-[#3B6824]'
              : 'border-[#DC2626]/30 bg-[#DC2626]/5 text-[#DC2626]'
          }`}
        >
          {feedback.type === 'ok' ? (
            <CheckCircle2 className="h-4 w-4 shrink-0" />
          ) : (
            <AlertTriangle className="h-4 w-4 shrink-0" />
          )}
          <span>{feedback.text}</span>
        </div>
      )}

      {/* Active Holds Alert Section */}
      <section aria-label="Institutional Holds" className="space-y-3">
        <div className="flex items-center justify-between">
          <h2 className="font-display text-base font-semibold text-[#0A0A0A] dark:text-[#FAFAFA]">
            Administrative &amp; Financial Holds
          </h2>
          <span className="font-mono-tabular text-xs text-[#737373]">
            {activeHolds.length} active
          </span>
        </div>

        {activeHolds.length === 0 ? (
          <div className="flex items-center gap-3 rounded-lg border border-[#16A34A]/30 bg-[#16A34A]/5 p-4 text-xs text-[#16A34A] dark:text-[#3B6824]">
            <CheckCircle2 className="h-4 w-4 shrink-0" />
            <span>
              Account Clear: No active registrar, financial, or academic holds on your student record.
            </span>
          </div>
        ) : (
          <SwissGrid className="grid grid-cols-1 gap-3 md:grid-cols-2">
            {activeHolds.map((hold) => (
              <SwissItem
                key={hold.id}
                className="rounded-lg border border-[#DC2626]/35 bg-[#DC2626]/5 p-4"
              >
                <div className="flex items-start justify-between gap-2" role="alert">
                  <div className="flex items-center gap-2">
                    <ShieldAlert className="h-4 w-4 shrink-0 text-[#DC2626]" />
                    <span className="text-sm font-semibold text-[#0A0A0A] dark:text-[#FAFAFA]">
                      {hold.title}
                    </span>
                  </div>
                  <span className="rounded border border-[#DC2626]/30 px-2 py-0.5 text-[10px] font-semibold uppercase tracking-wide text-[#DC2626]">
                    {hold.type}
                  </span>
                </div>
                <p className="mt-2 text-xs text-[#737373] dark:text-[#A3A3A3]">{hold.reason}</p>
                <div className="mt-3 flex flex-wrap gap-2 text-[11px]">
                  <span
                    className={`rounded border px-2 py-0.5 font-medium ${
                      hold.blocksRegistration
                        ? 'border-[#DC2626]/40 text-[#DC2626]'
                        : 'border-[#E5E5E5] text-[#737373] dark:border-[#262626]'
                    }`}
                  >
                    {hold.blocksRegistration ? 'Blocks Course Registration' : 'Registration Allowed'}
                  </span>
                  <span
                    className={`rounded border px-2 py-0.5 font-medium ${
                      hold.blocksTranscript
                        ? 'border-[#DC2626]/40 text-[#DC2626]'
                        : 'border-[#E5E5E5] text-[#737373] dark:border-[#262626]'
                    }`}
                  >
                    {hold.blocksTranscript ? 'Blocks Official Transcripts' : 'Transcripts Allowed'}
                  </span>
                </div>
                <p className="mt-3 border-t border-[#DC2626]/20 pt-2.5 text-[11px] text-[#737373] dark:text-[#A3A3A3]">
                  Resolution: Settle any overdue ledger items below or contact the Office of the Registrar ({hold.placedBy}).
                </p>
              </SwissItem>
            ))}
          </SwissGrid>
        )}
      </section>

      {/* Summary Cards */}
      <SwissGrid className="grid grid-cols-1 gap-4 sm:grid-cols-3">
        <SwissItem className="rounded-lg border border-[#E5E5E5] bg-[#FAFAFA] p-5 dark:border-[#262626] dark:bg-[#141414]">
          <span className="text-xs font-medium text-[#737373]">Total Charges</span>
          <div className="mt-2 font-mono-tabular text-2xl font-semibold text-[#0A0A0A] dark:text-[#FAFAFA]">
            {formatCurrencyCents(ledgerSummary.grossCharges)}
          </div>
        </SwissItem>
        <SwissItem className="rounded-lg border border-[#E5E5E5] bg-[#FAFAFA] p-5 dark:border-[#262626] dark:bg-[#141414]">
          <span className="text-xs font-medium text-[#737373]">Scholarships &amp; Payments</span>
          <div className="mt-2 font-mono-tabular text-2xl font-semibold text-[#16A34A] dark:text-[#3B6824]">
            {formatCurrencyCents(ledgerSummary.creditsAndPayments)}
          </div>
        </SwissItem>
        <SwissItem className="rounded-lg border border-[#E5E5E5] bg-[#FAFAFA] p-5 dark:border-[#262626] dark:bg-[#141414]">
          <span className="text-xs font-medium text-[#737373]">Net Balance Due</span>
          <div
            className={`mt-2 font-mono-tabular text-2xl font-semibold ${
              ledgerSummary.netBalance > 0
                ? 'text-[#DC2626]'
                : 'text-[#16A34A] dark:text-[#3B6824]'
            }`}
          >
            {formatCurrencyCents(ledgerSummary.netBalance)}
          </div>
        </SwissItem>
      </SwissGrid>

      {/* Itemized Ledger Table + Mobile Cards */}
      <section aria-label="Itemized Tuition Ledger" className="space-y-3">
        <div className="flex items-center justify-between">
          <h2 className="font-display text-base font-semibold text-[#0A0A0A] dark:text-[#FAFAFA]">
            Itemized Ledger &amp; Payment Receipts
          </h2>
          <span className="font-mono-tabular text-xs text-[#737373]">
            {studentInvoices.length} line item{studentInvoices.length === 1 ? '' : 's'}
          </span>
        </div>

        {studentInvoices.length === 0 ? (
          <div className="rounded-lg border border-[#E5E5E5] bg-[#FAFAFA] p-8 text-center text-sm text-[#737373] dark:border-[#262626] dark:bg-[#141414]">
            No tuition charges or aid entries posted for this academic cycle.
          </div>
        ) : (
          <>
            <div className="hidden overflow-x-auto rounded-lg border border-[#E5E5E5] bg-[#FAFAFA] sm:block dark:border-[#262626] dark:bg-[#141414]">
              <table className="w-full border-collapse text-left">
                <thead>
                  <tr className="border-b border-[#E5E5E5] text-xs font-medium text-[#737373] dark:border-[#262626]">
                    <th className="px-4 py-3">Issued</th>
                    <th className="px-4 py-3">Description</th>
                    <th className="px-3 py-3">Term</th>
                    <th className="px-3 py-3 text-right">Amount</th>
                    <th className="px-3 py-3">Status / Receipt</th>
                    <th className="px-4 py-3 text-right">Action</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#E5E5E5] text-sm dark:divide-[#262626]">
                  {studentInvoices.map((inv) => {
                    const termName = terms.find((t) => t.id === inv.termId)?.code ?? inv.termId;
                    const isCredit = inv.amountCents < 0 || inv.category === 'scholarship';
                    return (
                      <tr key={inv.id}>
                        <td className="px-4 py-3 font-mono-tabular text-xs text-[#737373]">
                          {inv.issuedAt}
                        </td>
                        <td className="px-4 py-3">
                          <div className="font-medium text-[#0A0A0A] dark:text-[#FAFAFA]">
                            {inv.title}
                          </div>
                          <div className="text-[11px] uppercase tracking-wide text-[#737373]">
                            {inv.category.replace('_', ' ')}
                          </div>
                        </td>
                        <td className="px-3 py-3 font-mono-tabular text-xs text-[#737373]">
                          {termName}
                        </td>
                        <td
                          className={`px-3 py-3 text-right font-mono-tabular font-semibold ${
                            isCredit
                              ? 'text-[#16A34A] dark:text-[#3B6824]'
                              : 'text-[#0A0A0A] dark:text-[#FAFAFA]'
                          }`}
                        >
                          {formatCurrencyCents(inv.amountCents)}
                        </td>
                        <td className="px-3 py-3 text-xs">
                          <div className="flex items-center gap-1.5 font-medium capitalize">
                            {inv.status === 'paid' || inv.status === 'credited' ? (
                              <FileCheck2 className="h-3.5 w-3.5 text-[#16A34A] dark:text-[#3B6824]" />
                            ) : (
                              <Receipt className="h-3.5 w-3.5 text-[#DC2626]" />
                            )}
                            <span>{inv.status}</span>
                          </div>
                          {inv.receiptNumber && (
                            <div className="mt-0.5 font-mono-tabular text-[11px] text-[#737373]">
                              {inv.receiptNumber} {inv.paidAt ? `· ${inv.paidAt}` : ''}
                            </div>
                          )}
                        </td>
                        <td className="px-4 py-3 text-right">
                          {inv.status === 'due' ? (
                            <motion.button
                              type="button"
                              whileTap={{ scale: 0.98 }}
                              transition={SWISS_TAP_TRANSITION}
                              disabled={payingId === inv.id}
                              onClick={() => void handlePay(inv.id)}
                              className="inline-flex min-h-[34px] items-center gap-1.5 rounded-lg bg-[#0A0A0A] px-3 py-1.5 text-xs font-medium text-white transition-opacity hover:opacity-90 disabled:opacity-50 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#0A0A0A] dark:bg-[#FAFAFA] dark:text-[#0A0A0A] dark:focus-visible:outline-[#FAFAFA]"
                            >
                              <CreditCard className="h-3.5 w-3.5" />
                              {payingId === inv.id ? 'Processing…' : 'Pay Invoice'}
                            </motion.button>
                          ) : (
                            <span className="text-xs text-[#737373]">Settled</span>
                          )}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>

            <SwissGrid className="space-y-3 sm:hidden">
              {studentInvoices.map((inv) => {
                const isCredit = inv.amountCents < 0 || inv.category === 'scholarship';
                return (
                  <SwissItem
                    key={inv.id}
                    className="rounded-lg border border-[#E5E5E5] bg-[#FAFAFA] p-4 dark:border-[#262626] dark:bg-[#141414]"
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div>
                        <span className="font-mono-tabular text-[11px] text-[#737373]">
                          {inv.issuedAt} · {inv.category.replace('_', ' ').toUpperCase()}
                        </span>
                        <h3 className="mt-0.5 text-sm font-medium text-[#0A0A0A] dark:text-[#FAFAFA]">
                          {inv.title}
                        </h3>
                      </div>
                      <span
                        className={`font-mono-tabular text-sm font-semibold ${
                          isCredit
                            ? 'text-[#16A34A] dark:text-[#3B6824]'
                            : 'text-[#0A0A0A] dark:text-[#FAFAFA]'
                        }`}
                      >
                        {formatCurrencyCents(inv.amountCents)}
                      </span>
                    </div>
                    <div className="mt-3 flex items-center justify-between border-t border-[#E5E5E5] pt-3 dark:border-[#262626]">
                      <span className="text-xs capitalize text-[#737373]">
                        {inv.status}
                        {inv.receiptNumber ? ` · ${inv.receiptNumber}` : ''}
                      </span>
                      {inv.status === 'due' && (
                        <motion.button
                          type="button"
                          whileTap={{ scale: 0.98 }}
                          transition={SWISS_TAP_TRANSITION}
                          disabled={payingId === inv.id}
                          onClick={() => void handlePay(inv.id)}
                          className="inline-flex min-h-[34px] items-center gap-1.5 rounded-lg bg-[#0A0A0A] px-3 py-1.5 text-xs font-medium text-white disabled:opacity-50 dark:bg-[#FAFAFA] dark:text-[#0A0A0A]"
                        >
                          <CreditCard className="h-3.5 w-3.5" />
                          {payingId === inv.id ? 'Processing…' : 'Pay Invoice'}
                        </motion.button>
                      )}
                    </div>
                  </SwissItem>
                );
              })}
            </SwissGrid>
          </>
        )}
      </section>
    </div>
  );
}

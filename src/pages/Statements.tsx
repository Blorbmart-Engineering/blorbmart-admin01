import { useMemo, useState } from 'react'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import toast from 'react-hot-toast'
import { Banknote, Download, FileText, RefreshCw, Store as StoreIcon, Bike, Wallet as WalletIcon } from 'lucide-react'
import {
  adminApi,
  errorMessage,
  type RiderStatement,
  type StatementLedgerRow,
  type StatementOrder,
  type StatementPayout,
  type StoreStatement,
} from '../lib/api'
import { dateTime, money, shortId, text } from '../lib/format'
import {
  Badge,
  Button,
  Card,
  DataTable,
  Detail,
  Empty,
  Input,
  Modal,
  PageHeader,
  Select,
  Stat,
  StatusBadge,
  Toolbar,
  type Column,
} from '../components/ui'

/**
 * Statements: one store's or one rider's money.
 *
 * For a store, every order is split into what the vendor is paid (their own
 * listed prices and add-ons) and what Blorbmart adds on top — markup, delivery,
 * service fee — with Paystack's cut beside it. The wallet's ledger and payouts
 * sit underneath, so "earned, paid, still owed" reads off one screen.
 *
 * Money paid to a vendor or rider outside the app is recorded here as an
 * offline payout: it comes off their wallet and shows in their own payout
 * history as "Paid directly by Blorbmart".
 */

type Kind = 'store' | 'rider'

const today = () => new Date(Date.now() + 3600000).toISOString().slice(0, 10)
const daysAgo = (n: number) => new Date(Date.now() + 3600000 - n * 86400000).toISOString().slice(0, 10)

const csvCell = (v: unknown) => {
  const s = v == null ? '' : String(v)
  return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s
}
const downloadCsv = (name: string, header: string[], rows: unknown[][]) => {
  const body = [header, ...rows].map((r) => r.map(csvCell).join(',')).join('\n')
  const url = URL.createObjectURL(new Blob([body], { type: 'text/csv' }))
  const a = document.createElement('a')
  a.href = url
  a.download = name
  document.body.appendChild(a)
  a.click()
  a.remove()
  URL.revokeObjectURL(url)
}

export default function Statements() {
  const queryClient = useQueryClient()
  const [kind, setKind] = useState<Kind>('store')
  const [ownerId, setOwnerId] = useState('')
  const [from, setFrom] = useState(daysAgo(30))
  const [to, setTo] = useState(today())
  const [status, setStatus] = useState('settled')
  const [tab, setTab] = useState<'orders' | 'wallet'>('orders')
  const [openOrder, setOpenOrder] = useState<StatementOrder | null>(null)
  const [payoutOpen, setPayoutOpen] = useState(false)

  const owners = useQuery({ queryKey: ['statement-owners'], queryFn: adminApi.statementOwners, staleTime: 5 * 60_000 })
  const list = kind === 'store' ? owners.data?.stores ?? [] : owners.data?.riders ?? []

  const statement = useQuery<StoreStatement | RiderStatement>({
    queryKey: ['statement', kind, ownerId, from, to, status],
    queryFn: (): Promise<StoreStatement | RiderStatement> =>
      kind === 'store'
        ? adminApi.storeStatement(ownerId, { from, to, status })
        : adminApi.riderStatement(ownerId, { from, to }),
    enabled: Boolean(ownerId),
    staleTime: 20_000,
  })
  const store = kind === 'store' ? (statement.data as StoreStatement | undefined) : undefined
  const rider = kind === 'rider' ? (statement.data as RiderStatement | undefined) : undefined
  const wallet = store?.wallet ?? rider?.wallet ?? null
  const name = store?.store.name ?? rider?.rider.name ?? ''

  const exportCsv = () => {
    if (store) {
      downloadCsv(
        `statement-${name.replace(/\W+/g, '-')}-${from}-to-${to}.csv`,
        ['date', 'order', 'customer', 'status', 'payment', 'items', 'vendorAmount', 'markup', 'deliveryFee', 'deliveryWaived', 'serviceFee', 'discount', 'customerPaid', 'paystackFee', 'creditedToWallet', 'notCredited'],
        store.orders.map((o) => [
          o.at, o.orderId, o.customer, o.orderStatus, `${o.paymentStatus}/${o.paymentMethod ?? ''}`,
          o.items.map((i) => `${i.quantity}x ${i.name} @${i.vendorPrice}${i.addonList.length ? ` +${i.addonList.map((a) => a.name).join('+')}` : ''}`).join('; '),
          o.vendorAmount, o.markup, o.deliveryFee, o.deliveryWaived, o.serviceFee, o.discount, o.customerPaid, o.paystackFee ?? '', o.credited, o.creditMismatch,
        ]),
      )
    } else if (rider) {
      downloadCsv(
        `statement-${name.replace(/\W+/g, '-')}-${from}-to-${to}.csv`,
        ['date', 'order', 'store', 'status', 'deliveryFee', 'deliveryWaived', 'riderEarning', 'platformCut', 'reimbursement', 'settled'],
        rider.deliveries.map((d) => [d.at, d.orderId, d.store, d.status, d.deliveryFee, d.deliveryWaived, d.earning, d.platformCut, d.reimbursement, d.settled ? 'yes' : 'no']),
      )
    }
  }

  const orderColumns: Column<StatementOrder>[] = [
    { key: 'at', header: 'Date', render: (o) => <span className="whitespace-nowrap text-[12.5px]">{dateTime(o.at)}</span> },
    {
      key: 'order',
      header: 'Order',
      render: (o) => (
        <div className="min-w-0">
          <p className="truncate font-semibold text-ink">{text(o.customer, 'Customer')}</p>
          <p className="truncate text-[11.5px] text-ink-faint">
            {o.orderId} · {o.items.map((i) => `${i.quantity}× ${i.name}`).join(', ')}
          </p>
        </div>
      ),
    },
    { key: 'status', header: 'Status', render: (o) => <StatusBadge status={o.orderStatus} /> },
    { key: 'vendor', header: 'Vendor gets', align: 'right', render: (o) => <span className="font-bold text-ink">{money(o.vendorAmount)}</span> },
    { key: 'markup', header: 'Markup', align: 'right', render: (o) => money(o.markup) },
    { key: 'delivery', header: 'Delivery', align: 'right', render: (o) => (o.deliveryWaived > 0 ? <span title="Waived">{money(o.deliveryFee)} <Badge tone="warn">waived</Badge></span> : money(o.deliveryFee)) },
    { key: 'service', header: 'Service', align: 'right', render: (o) => money(o.serviceFee) },
    { key: 'paid', header: 'Customer paid', align: 'right', render: (o) => money(o.customerPaid) },
    { key: 'paystack', header: 'Paystack fee', align: 'right', render: (o) => (o.paystackFee == null ? '—' : money(o.paystackFee)) },
    {
      key: 'credited',
      header: 'In wallet',
      align: 'right',
      render: (o) =>
        o.creditMismatch !== 0 ? <Badge tone="bad">{money(o.credited)} (owed {money(o.vendorAmount)})</Badge> : money(o.credited),
    },
  ]

  const deliveryColumns: Column<RiderStatement['deliveries'][number]>[] = [
    { key: 'at', header: 'Date', render: (d) => <span className="whitespace-nowrap text-[12.5px]">{dateTime(d.at)}</span> },
    { key: 'order', header: 'Order', render: (d) => <span><span className="font-semibold text-ink">{text(d.store)}</span> <span className="text-[11.5px] text-ink-faint">{d.orderId}</span></span> },
    { key: 'status', header: 'Status', render: (d) => <StatusBadge status={d.status} /> },
    { key: 'fee', header: 'Delivery fee', align: 'right', render: (d) => (d.deliveryWaived > 0 ? <span>{money(d.deliveryFee)} <Badge tone="warn">waived</Badge></span> : money(d.deliveryFee)) },
    { key: 'earning', header: `Rider gets (${rider?.riderSharePercent ?? 90}%)`, align: 'right', render: (d) => <span className="font-bold text-ink">{money(d.earning)}</span> },
    { key: 'cut', header: 'Blorbmart', align: 'right', render: (d) => money(d.platformCut) },
    { key: 'reimb', header: 'Reimbursed', align: 'right', render: (d) => money(d.reimbursement) },
    { key: 'settled', header: 'Paid to wallet', render: (d) => (d.settled ? <Badge tone="good">yes</Badge> : <Badge tone="warn">not yet</Badge>) },
  ]

  const ledgerColumns: Column<StatementLedgerRow>[] = [
    { key: 'at', header: 'Date', render: (r) => <span className="whitespace-nowrap text-[12.5px]">{dateTime(r.at)}</span> },
    { key: 'what', header: 'Entry', render: (r) => <span>{text(r.description || r.type)} {r.orderId && <span className="text-[11.5px] text-ink-faint">{r.orderId}</span>}</span> },
    { key: 'amount', header: 'Amount', align: 'right', render: (r) => <span className={r.direction === 'out' ? 'font-semibold text-bad' : 'font-semibold text-good'}>{r.direction === 'out' ? '−' : '+'}{money(r.amount)}</span> },
    { key: 'bal', header: 'Balance', align: 'right', render: (r) => money(r.balanceAfter) },
  ]

  const payoutColumns: Column<StatementPayout>[] = [
    { key: 'at', header: 'Date', render: (p) => <span className="whitespace-nowrap text-[12.5px]">{dateTime(p.at)}</span> },
    { key: 'amount', header: 'Amount', align: 'right', render: (p) => <span className="font-semibold text-ink">{money(p.amount)}</span> },
    { key: 'status', header: 'Status', render: (p) => (p.testPayout ? <Badge>test</Badge> : <StatusBadge status={p.status} />) },
    {
      key: 'to',
      header: 'Paid to',
      render: (p) =>
        p.offline ? (
          <Badge tone="info">offline · {p.method.replace('_', ' ')}</Badge>
        ) : (
          <span className="text-[12.5px]">{text(p.accountName)} {p.bankName ? `· ${p.bankName}` : ''} {p.accountMasked ?? ''}</span>
        ),
    },
    { key: 'ref', header: 'Reference', render: (p) => <span className="text-[12px]">{shortId(p.reference, 18)}</span> },
    { key: 'note', header: 'Note', render: (p) => <span className="text-[12px] text-ink-soft">{text(p.note, '')}</span> },
  ]

  const mismatches = store?.orders.filter((o) => o.creditMismatch !== 0).length ?? 0

  return (
    <>
      <PageHeader
        title="Statements"
        subtitle="Each store's and rider's money, order by order: what they earned, what we added, what they've been paid."
        actions={
          <>
            <Button size="sm" icon={Download} disabled={!statement.data} onClick={exportCsv}>
              Export CSV
            </Button>
            <Button size="sm" icon={RefreshCw} loading={statement.isFetching} disabled={!ownerId} onClick={() => statement.refetch()}>
              Refresh
            </Button>
          </>
        }
      />

      <Card className="mb-4">
        <Toolbar>
          <Select label="Statement for" value={kind} onChange={(e) => { setKind(e.target.value as Kind); setOwnerId(''); setTab('orders') }} className="w-36">
            <option value="store">A store</option>
            <option value="rider">A rider</option>
          </Select>
          <Select label={kind === 'store' ? 'Store' : 'Rider'} value={ownerId} onChange={(e) => setOwnerId(e.target.value)} className="w-64">
            <option value="">{owners.isLoading ? 'Loading…' : `Choose a ${kind}`}</option>
            {list.map((o) => (
              <option key={o.id} value={o.id}>{o.name}</option>
            ))}
          </Select>
          <Input label="From" type="date" value={from} max={to} onChange={(e) => setFrom(e.target.value)} className="w-40" />
          <Input label="To" type="date" value={to} min={from} onChange={(e) => setTo(e.target.value)} className="w-40" />
          {kind === 'store' && (
            <Select label="Orders" value={status} onChange={(e) => setStatus(e.target.value)} className="w-48">
              <option value="settled">Delivered &amp; paid (owed)</option>
              <option value="paid">All paid</option>
              <option value="open">Paid, not delivered yet</option>
              <option value="cancelled">Cancelled / refunded</option>
              <option value="all">Everything</option>
            </Select>
          )}
          <div className="flex gap-1.5 pb-0.5">
            {[['7 days', 7], ['30 days', 30], ['This month', -1]].map(([label, n]) => (
              <Button key={String(label)} size="sm" onClick={() => { setTo(today()); setFrom(n === -1 ? `${today().slice(0, 8)}01` : daysAgo(Number(n))) }}>
                {label}
              </Button>
            ))}
          </div>
        </Toolbar>
      </Card>

      {!ownerId ? (
        <Card>
          <Empty icon={FileText} title={`Choose a ${kind}`} message="Pick a store or rider above to see their statement." />
        </Card>
      ) : statement.isError ? (
        <Card>
          <Empty icon={FileText} title="Could not load the statement" message={errorMessage(statement.error)} action={<Button onClick={() => statement.refetch()}>Try again</Button>} />
        </Card>
      ) : (
        <>
          <div className="mb-4 grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
            {store && (
              <>
                <Stat label="Vendor earned (their prices)" value={money(store.summary.vendorEarned)} hint={`${store.summary.orders} orders in range`} icon={StoreIcon} tone="info" loading={statement.isLoading} />
                <Stat label="Customers paid" value={money(store.summary.customerPaid)} hint="Food + markup + delivery + service" loading={statement.isLoading} />
                <Stat label="Our fees" value={money(store.summary.markup + store.summary.serviceFees)} hint={`Markup ${money(store.summary.markup)} · Service ${money(store.summary.serviceFees)}`} loading={statement.isLoading} />
                <Stat label="Delivery" value={money(store.summary.deliveryFees)} hint={`${money(store.summary.deliveryWaived)} waived · Paystack fees ${money(store.summary.paystackFees)}`} loading={statement.isLoading} />
              </>
            )}
            {rider && (
              <>
                <Stat label="Deliveries" value={String(rider.summary.deliveries)} hint={rider.summary.unsettled ? `${rider.summary.unsettled} not yet paid to wallet` : 'All paid to wallet'} icon={Bike} tone="info" loading={statement.isLoading} />
                <Stat label="Rider earned" value={money(rider.summary.earnings)} hint={`${rider.riderSharePercent}% of each delivery fee`} loading={statement.isLoading} />
                <Stat label="Reimbursed" value={money(rider.summary.reimbursements)} hint="Food bought for market runs" loading={statement.isLoading} />
              </>
            )}
            {wallet && (
              <Stat
                label="In wallet now"
                value={money(wallet.available)}
                hint={`All-time: earned ${money(wallet.totals.allTime.credited)} · paid ${money(wallet.totals.allTime.paidOutInApp + wallet.totals.allTime.paidOutOffline)}`}
                icon={WalletIcon}
                tone={wallet.available > 0 ? 'warn' : 'good'}
                loading={statement.isLoading}
              />
            )}
          </div>

          {mismatches > 0 && (
            <div className="mb-4 rounded-xl border border-bad/40 bg-bad-soft px-4 py-3">
              <p className="text-[13px] font-bold text-bad">{mismatches} delivered order{mismatches > 1 ? 's' : ''} not credited correctly</p>
              <p className="mt-0.5 text-[12.5px] text-ink-soft">
                {money(store?.summary.creditMismatch)} the vendor earned in this range is not in their wallet. The rows are marked in red below.
              </p>
            </div>
          )}

          <Card
            bodyClassName="p-0"
            title={
              <Toolbar>
                <div className="flex gap-1.5 pb-0.5">
                  <Button size="sm" variant={tab === 'orders' ? 'primary' : undefined} onClick={() => setTab('orders')}>
                    {kind === 'store' ? `Orders (${store?.orders.length ?? 0})` : `Deliveries (${rider?.deliveries.length ?? 0})`}
                  </Button>
                  <Button size="sm" variant={tab === 'wallet' ? 'primary' : undefined} onClick={() => setTab('wallet')}>
                    Wallet &amp; payouts
                  </Button>
                </div>
                {wallet && (
                  <div className="ml-auto pb-0.5">
                    <Button size="sm" icon={Banknote} onClick={() => setPayoutOpen(true)}>
                      Record offline payout
                    </Button>
                  </div>
                )}
              </Toolbar>
            }
          >
            {tab === 'orders' && store && (
              <DataTable
                columns={orderColumns}
                rows={store.orders}
                keyOf={(o) => o.orderId}
                loading={statement.isLoading}
                onRowClick={(o) => setOpenOrder(o)}
                empty={<Empty icon={FileText} title="No orders" message="Nothing matches this range and filter." />}
              />
            )}
            {tab === 'orders' && rider && (
              <DataTable
                columns={deliveryColumns}
                rows={rider.deliveries}
                keyOf={(d) => d.id}
                loading={statement.isLoading}
                empty={<Empty icon={Bike} title="No deliveries" message="Nothing in this range." />}
              />
            )}
            {tab === 'wallet' && wallet && (
              <div className="space-y-6 p-4">
                <div>
                  <p className="mb-2 text-[13px] font-bold text-ink">Payouts in range</p>
                  <DataTable columns={payoutColumns} rows={wallet.payouts} keyOf={(p) => p.id} empty={<Empty icon={Banknote} title="No payouts in this range" />} />
                </div>
                <div>
                  <p className="mb-2 text-[13px] font-bold text-ink">Wallet ledger in range</p>
                  <DataTable columns={ledgerColumns} rows={[...wallet.ledger].reverse()} keyOf={(r) => r.id} empty={<Empty icon={WalletIcon} title="No wallet activity in this range" />} />
                </div>
              </div>
            )}
            {tab === 'wallet' && !wallet && !statement.isLoading && (
              <Empty icon={WalletIcon} title="No wallet" message="This store has no vendor account linked, so it has no wallet." />
            )}
          </Card>
        </>
      )}

      <Modal open={Boolean(openOrder)} onClose={() => setOpenOrder(null)} title={openOrder ? `Order ${openOrder.orderId}` : ''} footer={<Button onClick={() => setOpenOrder(null)}>Close</Button>}>
        {openOrder && (
          <div className="space-y-4">
            <div>
              <Detail label="Customer">{text(openOrder.customer)}</Detail>
              <Detail label="Placed">{dateTime(openOrder.at)}</Detail>
              <Detail label="Status"><StatusBadge status={openOrder.orderStatus} /> {openOrder.paymentStatus} · {text(openOrder.paymentMethod)}</Detail>
            </div>
            <div className="rounded-lg border border-line">
              <table className="w-full text-[12.5px]">
                <thead className="bg-raised text-ink-soft">
                  <tr><th className="px-3 py-2 text-left">Item</th><th className="px-3 py-2 text-right">Vendor price</th><th className="px-3 py-2 text-right">Customer price</th><th className="px-3 py-2 text-right">Vendor gets</th></tr>
                </thead>
                <tbody>
                  {openOrder.items.map((i, n) => (
                    <tr key={n} className="border-t border-line">
                      <td className="px-3 py-2">
                        {i.quantity}× {i.name}
                        {i.addonList.map((a) => <div key={a.name} className="text-[11.5px] text-ink-faint">+ {a.quantity > 1 ? `${a.quantity}× ` : ''}{a.name} {money(a.price)}</div>)}
                        {i.packaging > 0 && <div className="text-[11.5px] text-ink-faint">+ packaging {money(i.packaging)}</div>}
                      </td>
                      <td className="px-3 py-2 text-right">{money(i.vendorPrice)}</td>
                      <td className="px-3 py-2 text-right">{money(i.customerPrice)}</td>
                      <td className="px-3 py-2 text-right font-semibold">{money(i.vendorLine)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <div>
              <Detail label="Vendor gets"><span className="font-bold">{money(openOrder.vendorAmount)}</span>{openOrder.storeFundedDiscount > 0 && ` (after ${money(openOrder.storeFundedDiscount)} store-paid discount)`}</Detail>
              <Detail label="Our markup">{money(openOrder.markup)}</Detail>
              <Detail label="Delivery fee">{money(openOrder.deliveryFee)}{openOrder.deliveryWaived > 0 && ` (${money(openOrder.deliveryWaived)} waived)`}</Detail>
              <Detail label="Service fee">{money(openOrder.serviceFee)}</Detail>
              {openOrder.discount > 0 && <Detail label="Discount">−{money(openOrder.discount)}</Detail>}
              <Detail label="Customer paid"><span className="font-bold">{money(openOrder.customerPaid)}</span></Detail>
              <Detail label="Paystack fee">{openOrder.paystackFee == null ? 'None (wallet or not card)' : money(openOrder.paystackFee)}</Detail>
              <Detail label="In vendor wallet">{openOrder.creditMismatch !== 0 ? <Badge tone="bad">{money(openOrder.credited)}, should be {money(openOrder.vendorAmount)}</Badge> : money(openOrder.credited)}</Detail>
            </div>
          </div>
        )}
      </Modal>

      {wallet && (
        <OfflinePayoutModal
          open={payoutOpen}
          onClose={() => setPayoutOpen(false)}
          kind={kind}
          ownerId={ownerId}
          name={name}
          balance={wallet.available}
          onDone={() => {
            queryClient.invalidateQueries({ queryKey: ['statement'] })
            queryClient.invalidateQueries({ queryKey: ['withdrawals'] })
            setTab('wallet')
          }}
        />
      )}
    </>
  )
}

function OfflinePayoutModal({ open, onClose, kind, ownerId, name, balance, onDone }: {
  open: boolean
  onClose: () => void
  kind: Kind
  ownerId: string
  name: string
  balance: number
  onDone: () => void
}) {
  const [amount, setAmount] = useState('')
  const [paidAt, setPaidAt] = useState(today())
  const [method, setMethod] = useState<'bank_transfer' | 'cash' | 'pos'>('bank_transfer')
  const [reference, setReference] = useState('')
  const [note, setNote] = useState('')
  const value = Number(amount) || 0
  const after = useMemo(() => Math.round((balance - value) * 100) / 100, [balance, value])

  const save = useMutation({
    mutationFn: () =>
      adminApi.recordOfflinePayout({
        ownerType: kind === 'store' ? 'vendor' : 'rider',
        storeId: kind === 'store' ? ownerId : null,
        ownerId: kind === 'rider' ? ownerId : null,
        amount: value,
        paidAt: new Date(`${paidAt}T12:00:00+01:00`).toISOString(),
        method,
        reference,
        note,
      }),
    onSuccess: (r) => {
      toast.success(`Recorded. ${name}'s wallet is now ${money(r.balanceAfter)}.`)
      setAmount(''); setReference(''); setNote('')
      onDone()
      onClose()
    },
    onError: (e) => toast.error(errorMessage(e, 'The payout was not recorded.')),
  })

  return (
    <Modal
      open={open}
      onClose={onClose}
      title={`Record a payout to ${name}`}
      footer={
        <>
          <Button onClick={onClose}>Cancel</Button>
          <Button variant="primary" loading={save.isPending} disabled={!(value > 0) || value > balance || !reference.trim() || note.trim().length < 10} onClick={() => save.mutate()}>
            Take {money(value)} off the wallet
          </Button>
        </>
      }
    >
      <div className="space-y-3">
        <div className="rounded-lg border border-line bg-raised px-3 py-2.5 text-[12.5px] leading-relaxed text-ink-soft">
          For money you already paid outside the app: a transfer from your own account, cash or POS. It comes off their
          wallet and shows in their payout history as “Paid directly by Blorbmart”. No money is sent from here.
        </div>
        <Detail label="Wallet now"><span className="font-bold">{money(balance)}</span></Detail>
        <Input label="Amount paid (₦)" type="number" min="1" step="0.01" value={amount} onChange={(e) => setAmount(e.target.value)} />
        {value > 0 && (
          <p className={value > balance ? 'text-[12.5px] font-semibold text-bad' : 'text-[12.5px] text-ink-soft'}>
            {value > balance ? `That is more than the wallet holds (${money(balance)}).` : `Wallet after: ${money(after)}`}
          </p>
        )}
        <Input label="Date you paid" type="date" value={paidAt} max={today()} onChange={(e) => setPaidAt(e.target.value)} />
        <Select label="How" value={method} onChange={(e) => setMethod(e.target.value as typeof method)}>
          <option value="bank_transfer">Bank transfer</option>
          <option value="cash">Cash</option>
          <option value="pos">POS</option>
        </Select>
        <Input label="Transfer reference or receipt number" value={reference} onChange={(e) => setReference(e.target.value)} placeholder="e.g. session ID from your bank receipt" />
        <Input label="What it was for (recorded in the activity log)" value={note} onChange={(e) => setNote(e.target.value)} placeholder="e.g. Teriba's order of 19 Nov, paid from my account" />
      </div>
    </Modal>
  )
}

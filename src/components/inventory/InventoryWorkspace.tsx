"use client";
import { useState } from "react";
import { Toast } from "@/components/ui/toast";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import {
  Dialog,
  DialogBody,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { PageHeader } from "@/components/shared/page-header";
import {
  Boxes,
  ClipboardMinus,
  History,
  LockKeyhole,
  Plus,
  ShoppingBag,
} from "lucide-react";
import { QueryError, QuerySkeleton } from "@/components/shared/QueryState";
import { Skeleton } from "@/components/ui/skeleton";
import { useAuth } from "@/providers/auth-provider";
import { useInventory, useNotifications, useAdmin } from "@/hooks/queries";
import type {
  InventoryItem,
  StockDailyEntry,
  StockPurchase,
  StockPurchaseLine,
} from "@/types/domain";
import type { InventoryInput } from "@/services/api/types";
import { InventoryKpiCards } from "./InventoryKpiCards";
import { StockBalanceTable } from "./StockBalanceTable";
import { DailyStockLessCard } from "./DailyStockLessCard";
import { RestockAlertsCard } from "./RestockAlertsCard";
import { InventoryItemDialog } from "./InventoryItemDialog";
import { AddPurchaseDrawer } from "./AddPurchaseDrawer";
import { StockAdjustmentDialog } from "./StockAdjustmentDialog";
import { PurchasesTab } from "./PurchasesTab";
import { DailyEntriesTab } from "./DailyEntriesTab";
import { StockHistoryTab } from "./StockHistoryTab";
import { cn } from "@/lib/utils";
type Tab = "overview" | "purchases" | "daily" | "history";
const tabs: { id: Tab; label: string; icon: typeof Boxes }[] = [
  { id: "overview", label: "Stock overview", icon: Boxes },
  { id: "purchases", label: "Purchases", icon: ShoppingBag },
  { id: "daily", label: "Daily use & waste", icon: ClipboardMinus },
  { id: "history", label: "Stock history", icon: History },
];
export function InventoryWorkspace() {
  const { user } = useAuth();
  const admin = user?.role === "ADMIN" || user?.role === "BILLING";
  const [tab, setTab] = useState<Tab>("overview");
  const [itemDialog, setItemDialog] = useState<{
    item: InventoryItem | null;
  } | null>(null);
  const inventory = useInventory({
    loadPurchases: false,
    loadDailyEntries: false,
    loadMovements: !!itemDialog?.item,
  });
  const notifications = useNotifications();
  const adminUsers = useAdmin(user?.role === "ADMIN", false);
  const knownUsers = adminUsers.users.data ?? (user ? [user] : []);
  const [purchaseOpen, setPurchaseOpen] = useState(false);
  const [editingPurchase, setEditingPurchase] = useState<
    (StockPurchase & { lines: StockPurchaseLine[] }) | null
  >(null);
  const [editingEntry, setEditingEntry] = useState<StockDailyEntry | null>(null);
  const [adjustItem, setAdjustItem] = useState<InventoryItem | null>(null);
  const [historyItem, setHistoryItem] = useState("");
  const [notice, setNotice] = useState("");
  const items = inventory.items.data ?? [];
  const movements = inventory.movements.data ?? [];
  const busy =
    inventory.items.isLoading ||
    inventory.purchases.isLoading ||
    inventory.dailyEntries.isLoading ||
    inventory.movements.isLoading ||
    notifications.notifications.isLoading;
  const failed =
    inventory.items.isLoadingError ||
    inventory.purchases.isLoadingError ||
    inventory.dailyEntries.isLoadingError ||
    inventory.movements.isLoadingError ||
    notifications.notifications.isLoadingError;
  async function saveItem(input: InventoryInput) {
    if (!admin) throw new Error("Access denied");
    if (itemDialog?.item) {
      const {
        name,
        sku,
        unit,
        current_qty,
        unit_quantity,
        opening_balance_value,
        avg_unit_cost,
        min_limit_qty,
        critical_limit_qty,
        is_active,
      } = input;
      await inventory.updateItem.mutateAsync({
        id: itemDialog.item.id,
        input: {
          name,
          sku,
          unit,
          current_qty,
          unit_quantity,
          opening_balance_value,
          avg_unit_cost,
          min_limit_qty,
          critical_limit_qty,
          is_active,
        },
      });
    } else await inventory.createItem.mutateAsync(input);
    setNotice(itemDialog?.item ? "Stock item updated." : "Stock item created.");
  }
  return (
    <div className="mx-auto max-w-7xl space-y-6 overflow-x-clip">
      <PageHeader
        title="Inventory management"
        description="Track stock levels, purchases, daily usage, and restock alerts."
        actions={
          admin && (
            <>
              <Button
                variant="outline"
                size="lg"
                className="flex-1 bg-card sm:flex-initial"
                leftIcon={<Plus size={17} aria-hidden="true" />}
                onClick={() => setItemDialog({ item: null })}
              >
                New stock item
              </Button>
              <Button
                size="lg"
                className="flex-1 sm:flex-initial"
                leftIcon={<Plus size={17} aria-hidden="true" />}
                onClick={() => setPurchaseOpen(true)}
              >
                Add buying stock
              </Button>
            </>
          )
        }
      />
      {notice && <Toast message={notice} onDismiss={() => setNotice("")} />}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <nav
          className="pos-scroll no-scrollbar inline-flex max-w-full flex-nowrap items-center gap-1 overflow-x-auto rounded-2xl border border-border bg-card p-1.5 shadow-[0_2px_10px_rgba(16,59,32,0.04)]"
          aria-label="Inventory sections"
          role="group"
        >
          {tabs.map((t) => {
            const Icon = t.icon;
            const active = tab === t.id;
            return (
              <Button
                key={t.id}
                variant={active ? "default" : "ghost"}
                size="default"
                className={cn(
                  "shrink-0 whitespace-nowrap rounded-xl transition-all",
                  active
                    ? "shadow-xs"
                    : "text-muted-foreground hover:bg-muted/70 hover:text-foreground",
                )}
                aria-current={active ? "page" : undefined}
                aria-pressed={active}
                leftIcon={<Icon size={15} aria-hidden="true" />}
                onClick={() => setTab(t.id)}
              >
                {t.label}
              </Button>
            );
          })}
        </nav>
      </div>
      {busy ? (
        tab === "overview" ? (
          <div role="status" aria-label="Loading inventory" className="space-y-6">
            <div className="grid grid-cols-2 gap-3.5 md:grid-cols-3 lg:grid-cols-5">
              {[0, 1, 2, 3, 4].map((key) => <Skeleton key={key} className="h-28 rounded-2xl" />)}
            </div>
            <div className="grid grid-cols-1 items-stretch gap-5 xl:grid-cols-[minmax(0,1.85fr)_minmax(0,1fr)]">
              <Skeleton className="h-[30rem] rounded-2xl" />
              <Skeleton className="h-[30rem] rounded-2xl" />
            </div>
            {admin && <Skeleton className="h-44 rounded-2xl" />}
          </div>
        ) : <QuerySkeleton />
      ) : failed ? (
        <QueryError
          onRetry={() => {
            void Promise.all([
              inventory.items.refetch(),
              inventory.purchases.refetch(),
              inventory.dailyEntries.refetch(),
              inventory.movements.refetch(),
              notifications.notifications.refetch(),
            ]);
          }}
        />
      ) : tab === "overview" ? (
        <>
          <InventoryKpiCards items={items} />
          <div className="grid grid-cols-1 items-stretch gap-5 xl:grid-cols-[minmax(0,1.85fr)_minmax(0,1fr)]">
            <div className="min-w-0">
              <StockBalanceTable
                items={items}
                admin={admin}
                onLedger={(id) => {
                  setHistoryItem(String(id));
                  setTab("history");
                }}
                onEdit={(item) => setItemDialog({ item })}
                onAdjust={setAdjustItem}
              />
            </div>
            <aside className="min-w-0">
              {admin ? (
                <DailyStockLessCard
                  items={items}
                  pending={inventory.dailyEntry.isPending}
                  onSubmit={async (input) => {
                    await inventory.dailyEntry.mutateAsync(input);
                    setNotice("Daily stock entry recorded.");
                  }}
                />
              ) : (
                <div className="grid gap-5">
                  <Card className="flex gap-3 p-5">
                    <LockKeyhole size={20} className="shrink-0 text-muted-foreground" aria-hidden="true" />
                    <div>
                      <h2 className="font-semibold">Read-only access</h2>
                      <p className="mt-1 text-sm text-muted-foreground">
                        Stock entries and corrections are available to the admin
                        account.
                      </p>
                    </div>
                  </Card>
                  <RestockAlertsCard
                    alerts={notifications.notifications.data ?? []}
                    items={items}
                    admin={admin}
                    pending={notifications.markRead.isPending}
                    onRefresh={() => {
                      void notifications.notifications.refetch();
                    }}
                    onRead={(id) => {
                      notifications.markRead.mutate(id, {
                        onError: () =>
                          setNotice("Could not mark the alert as read."),
                      });
                    }}
                  />
                </div>
              )}
            </aside>
          </div>
          {admin && (
            <RestockAlertsCard
              layout="grid"
              alerts={notifications.notifications.data ?? []}
              items={items}
              admin={admin}
              pending={notifications.markRead.isPending}
              onRefresh={() => {
                void notifications.notifications.refetch();
              }}
              onRead={(id) => {
                notifications.markRead.mutate(id, {
                  onError: () =>
                    setNotice("Could not mark the alert as read."),
                });
              }}
            />
          )}
        </>
      ) : tab === "purchases" ? (
        <PurchasesTab
          purchases={inventory.purchases.data ?? []}
          items={items}
          users={knownUsers}
          admin={admin}
          onEdit={setEditingPurchase}
        />
      ) : tab === "daily" ? (
        <DailyEntriesTab
          entries={inventory.dailyEntries.data ?? []}
          items={items}
          users={knownUsers}
          admin={admin}
          onEdit={setEditingEntry}
        />
      ) : (
        <StockHistoryTab
          movements={movements}
          items={items}
          users={knownUsers}
          selected={historyItem}
          onSelected={setHistoryItem}
        />
      )}{" "}
      {admin && itemDialog && (
        <InventoryItemDialog
          item={itemDialog.item}
          hasMovements={
            !!itemDialog.item &&
            movements.some((m) => m.inventory_item_id === itemDialog.item!.id)
          }
          onClose={() => setItemDialog(null)}
          onSave={saveItem}
          pending={
            inventory.createItem.isPending || inventory.updateItem.isPending
          }
        />
      )}{" "}
      {admin && (purchaseOpen || editingPurchase) && (
        <AddPurchaseDrawer
          items={items}
          purchase={editingPurchase}
          onClose={() => {
            setPurchaseOpen(false);
            setEditingPurchase(null);
          }}
          onSave={async (input) => {
            if (editingPurchase) {
              await inventory.updatePurchase.mutateAsync({
                id: editingPurchase.id,
                input,
              });
              setNotice("Purchase updated.");
            } else {
              await inventory.purchase.mutateAsync(input);
              setNotice("Buying stock recorded.");
            }
          }}
          pending={inventory.purchase.isPending || inventory.updatePurchase.isPending}
        />
      )}{" "}
      {admin && editingEntry && (
        <Dialog
          open
          onOpenChange={(v) => {
            if (!v && !inventory.updateDailyEntry.isPending) setEditingEntry(null);
          }}
        >
          <DialogContent>
            <DialogHeader>
              <DialogTitle className="text-lg font-bold">
                Edit daily stock entry
              </DialogTitle>
              <DialogDescription className="text-sm text-muted-foreground">
                Correct recorded kitchen usage, wasted quantities, or notes cleanly.
              </DialogDescription>
            </DialogHeader>
            <DialogBody>
              <DailyStockLessCard
                items={items}
                editingEntry={editingEntry}
                embedded
                pending={inventory.updateDailyEntry.isPending}
                onCancel={() => setEditingEntry(null)}
                onSubmit={async (input) => {
                  await inventory.updateDailyEntry.mutateAsync({
                    id: editingEntry.id,
                    input,
                  });
                  setEditingEntry(null);
                  setNotice("Daily stock entry updated.");
                }}
              />
            </DialogBody>
          </DialogContent>
        </Dialog>
      )}{" "}
      {admin && adjustItem && (
        <StockAdjustmentDialog
          item={adjustItem}
          items={inventory.items.data}
          onClose={() => setAdjustItem(null)}
          onSave={async (input) => {
            await inventory.adjust.mutateAsync(input);
            setNotice("Stock correction recorded.");
          }}
          pending={inventory.adjust.isPending}
        />
      )}
    </div>
  );
}

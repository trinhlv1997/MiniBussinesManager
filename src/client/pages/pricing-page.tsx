import { canManagePricing } from "@shared/permissions";
import { PageHeader } from "@/components/common/page-header";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { useSession } from "@/features/auth/use-auth";
import { CostTab, DiscountTab, HistoryTab, PriceListTab, SettingsTab } from "@/features/pricing/pricing-tabs";
import { QuoteCalculator } from "@/features/pricing/quote-calculator";
import { useListParams } from "@/hooks/use-list-params";

const MANAGER_TABS = ["cost", "discount", "settings", "history"];

/**
 * Bảng giá & Chiết khấu. Mọi vai trò: Bảng giá (giá bán) và Tính báo giá.
 * Quản trị / Quản lý thêm: Giá vốn & lợi nhuận, Chiết khấu, Thông số chung, Lịch sử (server cũng chặn).
 */
export default function PricingPage() {
  const params = useListParams();
  const { data: me } = useSession();
  const manages = me ? canManagePricing(me.role) : false;
  const requested = params.get("tab") || "prices";
  const tab = !manages && MANAGER_TABS.includes(requested) ? "prices" : requested;

  return (
    <>
      <PageHeader
        title="Bảng giá & Chiết khấu"
        description={
          manages
            ? "Giá bán, giá vốn, lợi nhuận và chiết khấu NPP theo giá trị đơn. Giá bán ở đây cũng là giá dùng khi xuất kho."
            : "Giá bán theo loại khách và tính báo giá nhanh."
        }
      />
      <Tabs value={tab} onValueChange={(next) => params.update({ tab: next, search: undefined, status: undefined, page: undefined })}>
        <TabsList className="mb-4 max-w-full justify-start overflow-x-auto">
          <TabsTrigger value="prices">Bảng giá</TabsTrigger>
          {manages && <TabsTrigger value="cost">Giá vốn & lợi nhuận</TabsTrigger>}
          {manages && <TabsTrigger value="discount">Chiết khấu</TabsTrigger>}
          <TabsTrigger value="quote">Tính báo giá</TabsTrigger>
          {manages && <TabsTrigger value="settings">Thông số chung</TabsTrigger>}
          {manages && <TabsTrigger value="history">Lịch sử</TabsTrigger>}
        </TabsList>
        <TabsContent value="prices"><PriceListTab manages={manages} /></TabsContent>
        <TabsContent value="quote"><QuoteCalculator seesCost={manages} /></TabsContent>
        {manages && (
          <>
            <TabsContent value="cost"><CostTab /></TabsContent>
            <TabsContent value="discount"><DiscountTab /></TabsContent>
            <TabsContent value="settings"><SettingsTab /></TabsContent>
            <TabsContent value="history"><HistoryTab /></TabsContent>
          </>
        )}
      </Tabs>
    </>
  );
}

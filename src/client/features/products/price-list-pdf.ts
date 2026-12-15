import type { Content, TableCell, TDocumentDefinitions } from "pdfmake/interfaces";
import { formatDate, formatNumber, vnToday } from "@shared/format";
import { PRICE_COLUMN_LABELS, PRICE_LIST_KIND_INFO, type PriceColumn, type PriceListKind } from "@shared/price-list";
import type { CompanySettings, PriceListItem } from "@shared/types";
import { loadPdfMake, logoForPdf } from "@/lib/pdf";

const INK = "#111111";
const BLUE = "#1d3fbf";
const MUTED = "#666666";
const GROUP_FILL = "#eef2fb";

export const priceListFileName = (kind: PriceListKind, day = vnToday()) => {
  const slug = { full: "day-du", distributor: "npp", dealer: "dai-ly", retail: "gia-niem-yet" }[kind];
  return `bang-gia-${slug}-${day}.pdf`;
};

type PriceListInput = {
  kind: PriceListKind;
  items: PriceListItem[];
  company: CompanySettings;
  /** Logo dạng data URL PNG/JPEG (pdfmake không đọc được WebP). */
  logo: string | null;
  /** Mô tả bộ lọc đang áp dụng (vd "Danh mục: Đèn LED"), in dưới tiêu đề. */
  scope?: string | null;
  today?: string;
};

const priceOf = (item: PriceListItem, column: PriceColumn): number | null =>
  column === "retail" ? item.retailPrice : column === "dealer" ? item.dealerPrice : item.distributorPrice;

/**
 * Tạo nội dung PDF bảng giá (hàm thuần, không tải thư viện). Sản phẩm nhóm theo danh mục (items đã xếp
 * theo danh mục từ server). Cột giá chính của người nhận (NPP / Đại lý) in đậm màu xanh, Giá niêm yết để tham khảo.
 */
export function buildPriceListDefinition({ kind, items, company, logo, scope, today = vnToday() }: PriceListInput): TDocumentDefinitions {
  const info = PRICE_LIST_KIND_INFO[kind];
  const columns = info.columns;
  // Bảng NPP / Đại lý: nhấn giá của người nhận; bảng đầy đủ và bảng lẻ không nhấn cột nào.
  const primary: PriceColumn | null = kind === "distributor" ? "distributor" : kind === "dealer" ? "dealer" : null;
  const columnCount = 4 + columns.length;

  const head = (text: string, alignment: "center" | "right" | "left" = "center"): TableCell => ({ text, bold: true, alignment, color: "#ffffff", fillColor: BLUE });
  const body: TableCell[][] = [
    [head("STT"), head("Mã hàng", "left"), head("Tên sản phẩm", "left"), head("ĐVT"), ...columns.map((column) => head(PRICE_COLUMN_LABELS[column], "right"))],
  ];

  let group: string | null = null;
  let index = 0;
  for (const item of items) {
    if (item.categoryName !== group) {
      group = item.categoryName;
      body.push([
        { text: group.toUpperCase(), bold: true, colSpan: columnCount, fillColor: GROUP_FILL, color: BLUE },
        ...Array.from({ length: columnCount - 1 }, () => ({})),
      ]);
    }
    index += 1;
    body.push([
      { text: String(index), alignment: "center" },
      { text: item.sku },
      {
        stack: [
          { text: item.name },
          ...(item.brand ? [{ text: item.brand, fontSize: 7.5, color: MUTED }] : []),
        ],
      },
      { text: item.unit, alignment: "center" },
      ...columns.map((column): TableCell => {
        const price = priceOf(item, column);
        const strong = column === primary;
        return { text: price === null ? "" : formatNumber(price), alignment: "right", bold: strong, color: strong ? BLUE : INK };
      }),
    ]);
  }
  if (items.length === 0) {
    body.push([
      { text: "Không có sản phẩm đang kinh doanh phù hợp.", italics: true, alignment: "center", colSpan: columnCount, color: MUTED },
      ...Array.from({ length: columnCount - 1 }, () => ({})),
    ]);
  }

  const priceWidth = columns.length === 1 ? 80 : 70;
  const table: Content = {
    table: {
      headerRows: 1,
      dontBreakRows: true,
      widths: [24, 62, "*", 36, ...columns.map(() => priceWidth)],
      body,
    },
    layout: {
      hLineWidth: () => 0.5,
      vLineWidth: () => 0.5,
      hLineColor: () => "#b8c2dc",
      vLineColor: () => "#b8c2dc",
      paddingTop: () => 3,
      paddingBottom: () => 3,
    },
  };

  return {
    pageSize: "A4",
    pageMargins: [32, 32, 32, 40],
    info: { title: `${info.title} ${formatDate(today)}`, author: company.companyName },
    defaultStyle: { font: "Roboto", fontSize: 9, color: INK, lineHeight: 1.1 },
    footer: (currentPage, pageCount) => ({
      columns: [
        { text: `${company.companyName}${company.phone ? ` · ${company.phone}` : ""}`, fontSize: 7.5, color: MUTED },
        { text: `Trang ${currentPage}/${pageCount}`, alignment: "right", fontSize: 7.5, color: MUTED },
      ],
      margin: [32, 14, 32, 0],
    }),
    content: [
      {
        columns: [
          ...(logo ? [{ image: logo, fit: [46, 46] as [number, number], width: 54 }] : []),
          {
            width: "*",
            stack: [
              { text: company.companyName, bold: true, fontSize: 10.5 },
              ...(company.address ? [{ text: company.address, color: BLUE, fontSize: 8.5 }] : []),
              ...([company.phone && `Điện thoại: ${company.phone}`, company.email && `Email: ${company.email}`].some(Boolean)
                ? [{ text: [company.phone && `Điện thoại: ${company.phone}`, company.email && `Email: ${company.email}`].filter(Boolean).join("   ·   "), fontSize: 8.5 }]
                : []),
            ],
          },
          ...(kind === "full" ? [{ text: "Lưu hành nội bộ", width: "auto" as const, italics: true, color: "#c92a2a", fontSize: 8.5 }] : []),
        ],
        columnGap: 8,
      },
      { text: info.title, bold: true, fontSize: 16, alignment: "center", margin: [0, 12, 0, 3] },
      { text: `Áp dụng từ ngày ${formatDate(today)}`, italics: true, alignment: "center" },
      ...(scope ? [{ text: scope, alignment: "center" as const, color: MUTED, margin: [0, 2, 0, 0] as [number, number, number, number] }] : []),
      { text: "Đơn vị tính: VND", alignment: "right", fontSize: 8, color: MUTED, margin: [0, 8, 0, 3] },
      table,
      {
        margin: [0, 8, 0, 0],
        fontSize: 8,
        color: MUTED,
        stack: [
          "Đơn giá chưa bao gồm thuế GTGT (VAT).",
          "Giá có thể thay đổi theo thời điểm; vui lòng liên hệ để có báo giá mới nhất.",
        ],
      },
    ],
  };
}

export async function priceListPdfBlob(input: Omit<PriceListInput, "logo">): Promise<Blob> {
  const [logo, pdfMake] = await Promise.all([logoForPdf(input.company.logo), loadPdfMake()]);
  return pdfMake.createPdf(buildPriceListDefinition({ ...input, logo })).getBlob();
}

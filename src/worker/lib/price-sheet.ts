/**
 * File Excel bảng giá gửi khách (Bảng giá & Chiết khấu → Xuất Excel cho khách).
 *
 * Chỉ có GIÁ BÁN (không giá vốn). Ô màu vàng khách sửa được: % chiết khấu chung, % chiết khấu từng dòng
 * và số lượng; giá sau chiết khấu, thành tiền và tổng cộng là công thức Excel nên tự tính lại.
 * Các ô khác bị khoá (bảo vệ trang tính không mật khẩu) để khách không lỡ tay sửa giá.
 * Giá trị tính sẵn được ghi kèm công thức, để trình xem không tự tính (xem trước trên điện thoại) vẫn thấy số.
 */
import { discountedPrice } from "@shared/pricing-calc";
import { columnName, escapeXml, sheetNameOf, workbookFiles, zipWorkbook } from "./xlsx";

export type PriceSheetRow = { sku: string; name: string; unit: string; listPrice: number; price: number };

export type PriceSheetInput = {
  title: string;
  company: { name: string; address: string | null; phone: string | null; email: string | null };
  customerName: string | null;
  /** dd/mm/yyyy */
  date: string;
  /** Nhãn cột giá bán theo loại khách, vd "Giá NPP". */
  priceLabel: string;
  /** Có cột Giá niêm yết riêng (khách lẻ thì giá bán chính là giá niêm yết nên bỏ). */
  showListPrice: boolean;
  /** Chiết khấu chung ban đầu, thập phân (0.05 = 5%). */
  discountRate: number;
  rows: PriceSheetRow[];
  /** Ghi chú cuối bảng (mức chiết khấu theo giá trị đơn…). */
  notes: string[];
};

/** Chỉ số cellXfs trong STYLES. */
const S = { title: 1, muted: 2, subtitle: 3, header: 4, text: 5, money: 6, percentInput: 7, qtyInput: 8, moneyBold: 9, textBold: 10, center: 11, label: 12 } as const;

const STYLES = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<styleSheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">
<numFmts count="2"><numFmt numFmtId="164" formatCode="#,##0"/><numFmt numFmtId="165" formatCode="0.00%"/></numFmts>
<fonts count="5">
<font><sz val="11"/><name val="Calibri"/><family val="2"/></font>
<font><b/><sz val="11"/><name val="Calibri"/><family val="2"/></font>
<font><b/><sz val="16"/><color rgb="FF1F3A68"/><name val="Calibri"/><family val="2"/></font>
<font><i/><sz val="10"/><color rgb="FF666666"/><name val="Calibri"/><family val="2"/></font>
<font><b/><sz val="13"/><color rgb="FF1F3A68"/><name val="Calibri"/><family val="2"/></font>
</fonts>
<fills count="4"><fill><patternFill patternType="none"/></fill><fill><patternFill patternType="gray125"/></fill><fill><patternFill patternType="solid"><fgColor rgb="FFDCE6F2"/><bgColor indexed="64"/></patternFill></fill><fill><patternFill patternType="solid"><fgColor rgb="FFFFF2CC"/><bgColor indexed="64"/></patternFill></fill></fills>
<borders count="2"><border><left/><right/><top/><bottom/><diagonal/></border><border><left style="thin"><color rgb="FFB4C2D6"/></left><right style="thin"><color rgb="FFB4C2D6"/></right><top style="thin"><color rgb="FFB4C2D6"/></top><bottom style="thin"><color rgb="FFB4C2D6"/></bottom><diagonal/></border></borders>
<cellStyleXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0"/></cellStyleXfs>
<cellXfs count="13">
<xf numFmtId="0" fontId="0" fillId="0" borderId="0" xfId="0"/>
<xf numFmtId="0" fontId="2" fillId="0" borderId="0" xfId="0" applyFont="1"/>
<xf numFmtId="0" fontId="3" fillId="0" borderId="0" xfId="0" applyFont="1" applyAlignment="1"><alignment wrapText="1" vertical="top"/></xf>
<xf numFmtId="0" fontId="4" fillId="0" borderId="0" xfId="0" applyFont="1"/>
<xf numFmtId="0" fontId="1" fillId="2" borderId="1" xfId="0" applyFont="1" applyFill="1" applyBorder="1" applyAlignment="1"><alignment horizontal="center" vertical="center" wrapText="1"/></xf>
<xf numFmtId="0" fontId="0" fillId="0" borderId="1" xfId="0" applyBorder="1" applyAlignment="1"><alignment vertical="center" wrapText="1"/></xf>
<xf numFmtId="164" fontId="0" fillId="0" borderId="1" xfId="0" applyNumberFormat="1" applyBorder="1"/>
<xf numFmtId="165" fontId="1" fillId="3" borderId="1" xfId="0" applyNumberFormat="1" applyFont="1" applyFill="1" applyBorder="1" applyProtection="1"><protection locked="0"/></xf>
<xf numFmtId="164" fontId="0" fillId="3" borderId="1" xfId="0" applyNumberFormat="1" applyFill="1" applyBorder="1" applyProtection="1"><protection locked="0"/></xf>
<xf numFmtId="164" fontId="1" fillId="0" borderId="1" xfId="0" applyNumberFormat="1" applyFont="1" applyBorder="1"/>
<xf numFmtId="0" fontId="1" fillId="0" borderId="1" xfId="0" applyFont="1" applyBorder="1" applyAlignment="1"><alignment horizontal="right"/></xf>
<xf numFmtId="0" fontId="0" fillId="0" borderId="1" xfId="0" applyBorder="1" applyAlignment="1"><alignment horizontal="center" vertical="center"/></xf>
<xf numFmtId="0" fontId="1" fillId="0" borderId="0" xfId="0" applyFont="1" applyAlignment="1"><alignment horizontal="right" vertical="center"/></xf>
</cellXfs>
<cellStyles count="1"><cellStyle name="Normal" xfId="0" builtinId="0"/></cellStyles>
</styleSheet>`;

const text = (ref: string, value: string, style: number = S.text) =>
  `<c r="${ref}" s="${style}" t="inlineStr"><is><t xml:space="preserve">${escapeXml(value)}</t></is></c>`;
const number = (ref: string, value: number, style: number) => `<c r="${ref}" s="${style}"><v>${value}</v></c>`;
/** Công thức kèm giá trị tính sẵn (null = để trống tới khi Excel tính). */
const formula = (ref: string, expression: string, cached: number | null, style: number) =>
  `<c r="${ref}" s="${style}"><f>${escapeXml(expression)}</f>${cached === null ? "" : `<v>${cached}</v>`}</c>`;
/** Ô trống có viền (để khung bảng liền mạch). */
const blank = (ref: string, style: number) => `<c r="${ref}" s="${style}"/>`;

type Key = "no" | "sku" | "name" | "unit" | "list" | "price" | "rate" | "net" | "qty" | "amount";

/** Vị trí cố định của bảng. */
const DISCOUNT_ROW = 7;
const HEADER_ROW = 9;

export function priceSheetXlsx(input: PriceSheetInput): Uint8Array {
  // Cột theo thứ tự: STT, Mã, Tên, ĐVT, [Giá niêm yết], Giá bán, CK %, Giá sau CK, Số lượng, Thành tiền.
  const keys: Key[] = ["no", "sku", "name", "unit", ...(input.showListPrice ? (["list"] as const) : []), "price", "rate", "net", "qty", "amount"];
  const col = Object.fromEntries(keys.map((key, index) => [key, columnName(index)])) as Record<Key, string>;
  const last = col.amount;
  const headers: Record<Key, string> = {
    no: "STT",
    sku: "Mã SP",
    name: "Tên sản phẩm",
    unit: "ĐVT",
    list: "Giá niêm yết (₫)",
    price: `${input.priceLabel} (₫)`,
    rate: "Chiết khấu (%)",
    net: "Giá sau chiết khấu (₫)",
    qty: "Số lượng",
    amount: "Thành tiền (₫)",
  };
  const widths: Record<Key, number> = { no: 6, sku: 12, name: 38, unit: 8, list: 15, price: 15, rate: 13, net: 17, qty: 11, amount: 18 };

  const rows: string[] = [];
  const merges: string[] = [];
  const row = (index: number, cells: string, height?: number) =>
    rows.push(`<row r="${index}"${height ? ` ht="${height}" customHeight="1"` : ""}>${cells}</row>`);
  const mergedLine = (index: number, value: string, style: number, height?: number) => {
    row(index, text(`A${index}`, value, style), height);
    merges.push(`A${index}:${last}${index}`);
  };

  const contact = [input.company.address, input.company.phone && `ĐT: ${input.company.phone}`, input.company.email && `Email: ${input.company.email}`].filter(Boolean).join(" · ");
  mergedLine(1, input.company.name, S.title, 24);
  if (contact) mergedLine(2, contact, S.muted);
  mergedLine(4, input.title, S.subtitle, 20);
  mergedLine(5, [input.customerName && `Khách hàng: ${input.customerName}`, `Ngày: ${input.date}`].filter(Boolean).join("    "), S.muted);

  // Ô chiết khấu chung nằm thẳng cột "Chiết khấu (%)" của bảng.
  const discountRef = `${col.rate}${DISCOUNT_ROW}`;
  const labelEnd = columnName(keys.indexOf("rate") - 1);
  row(DISCOUNT_ROW, text(`A${DISCOUNT_ROW}`, "Chiết khấu chung (sửa ô vàng):", S.label) + number(discountRef, input.discountRate, S.percentInput), 20);
  merges.push(`A${DISCOUNT_ROW}:${labelEnd}${DISCOUNT_ROW}`);
  mergedLine(
    8,
    "Ô màu vàng sửa được: chiết khấu chung, chiết khấu từng dòng và số lượng. Giá sau chiết khấu, thành tiền và tổng cộng tự tính lại.",
    S.muted,
    30,
  );

  row(HEADER_ROW, keys.map((key) => text(`${col[key]}${HEADER_ROW}`, headers[key], S.header)).join(""), 32);

  const first = HEADER_ROW + 1;
  input.rows.forEach((item, index) => {
    const r = first + index;
    const net = discountedPrice(item.price, input.discountRate);
    const cells = [
      number(`${col.no}${r}`, index + 1, S.center),
      text(`${col.sku}${r}`, item.sku),
      text(`${col.name}${r}`, item.name),
      text(`${col.unit}${r}`, item.unit, S.center),
      input.showListPrice ? number(`${col.list}${r}`, item.listPrice, S.money) : "",
      number(`${col.price}${r}`, item.price, S.money),
      // Mặc định theo ô chiết khấu chung; khách gõ số khác vào dòng nào thì dòng đó dùng số riêng.
      formula(`${col.rate}${r}`, `$${col.rate}$${DISCOUNT_ROW}`, input.discountRate, S.percentInput),
      formula(`${col.net}${r}`, `ROUND(${col.price}${r}*(1-${col.rate}${r}),0)`, net, S.money),
      blank(`${col.qty}${r}`, S.qtyInput),
      formula(`${col.amount}${r}`, `IF(${col.qty}${r}="","",${col.net}${r}*${col.qty}${r})`, null, S.money),
    ];
    row(r, cells.join(""));
  });

  const lastItem = first + Math.max(input.rows.length, 1) - 1;
  const totalRow = lastItem + 1;
  const qtyIndex = keys.indexOf("qty");
  row(
    totalRow,
    text(`A${totalRow}`, "Tổng cộng (chưa VAT)", S.textBold) +
      keys.slice(1, qtyIndex + 1).map((key) => blank(`${col[key]}${totalRow}`, S.textBold)).join("") +
      formula(`${col.amount}${totalRow}`, `SUM(${col.amount}${first}:${col.amount}${lastItem})`, 0, S.moneyBold),
    20,
  );
  merges.push(`A${totalRow}:${col.qty}${totalRow}`);

  let noteRow = totalRow + 2;
  for (const note of ["Giá tính bằng VNĐ, chưa bao gồm thuế VAT.", ...input.notes]) {
    mergedLine(noteRow, note, S.muted);
    noteRow += 1;
  }

  const rateRange = `${discountRef} ${col.rate}${first}:${col.rate}${lastItem}`;
  const qtyRange = `${col.qty}${first}:${col.qty}${lastItem}`;
  const sheetXml = [
    '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>',
    '<worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships">',
    '<sheetPr><pageSetUpPr fitToPage="1"/></sheetPr>',
    `<dimension ref="A1:${last}${noteRow}"/>`,
    `<sheetViews><sheetView workbookViewId="0" showGridLines="0"><pane ySplit="${HEADER_ROW}" topLeftCell="A${first}" activePane="bottomLeft" state="frozen"/><selection pane="bottomLeft" activeCell="${discountRef}" sqref="${discountRef}"/></sheetView></sheetViews>`,
    '<sheetFormatPr defaultRowHeight="15"/>',
    `<cols>${keys.map((key, index) => `<col min="${index + 1}" max="${index + 1}" width="${widths[key]}" customWidth="1"/>`).join("")}</cols>`,
    `<sheetData>${rows.join("")}</sheetData>`,
    // Khoá trang tính (không mật khẩu): chỉ ô vàng sửa được; vẫn cho chỉnh độ rộng cột / dòng.
    '<sheetProtection sheet="1" objects="1" scenarios="1" formatColumns="0" formatRows="0"/>',
    `<mergeCells count="${merges.length}">${merges.map((ref) => `<mergeCell ref="${ref}"/>`).join("")}</mergeCells>`,
    '<dataValidations count="2">',
    `<dataValidation type="decimal" allowBlank="1" showErrorMessage="1" errorTitle="Chiết khấu không hợp lệ" error="Nhập % từ 0% đến 99%, ví dụ 5%." sqref="${rateRange}"><formula1>0</formula1><formula2>0.99</formula2></dataValidation>`,
    `<dataValidation type="whole" allowBlank="1" showErrorMessage="1" errorTitle="Số lượng không hợp lệ" error="Nhập số nguyên lớn hơn hoặc bằng 0." sqref="${qtyRange}"><formula1>0</formula1><formula2>10000000</formula2></dataValidation>`,
    "</dataValidations>",
    '<pageMargins left="0.4" right="0.4" top="0.5" bottom="0.5" header="0.3" footer="0.3"/>',
    '<pageSetup paperSize="9" orientation="landscape" fitToWidth="1" fitToHeight="0"/>',
    "</worksheet>",
  ].join("");

  const sheetName = "Bảng giá";
  const quoted = `'${sheetNameOf(sheetName).replace(/'/g, "''")}'`;
  return zipWorkbook(
    workbookFiles({
      sheetName,
      sheetXml,
      styles: STYLES,
      // In: lặp lại dòng tiêu đề bảng ở mỗi trang.
      definedNames: `<definedName name="_xlnm.Print_Titles" localSheetId="0">${quoted}!$${HEADER_ROW}:$${HEADER_ROW}</definedName>`,
      recalculate: true,
    }),
  );
}

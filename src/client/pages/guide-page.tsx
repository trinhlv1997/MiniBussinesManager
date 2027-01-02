import type { ReactNode } from "react";
import { Link } from "react-router";
import { Lightbulb, TriangleAlert } from "lucide-react";
import { ATTENDANCE_RETENTION_DAYS, DEFAULT_SCHEDULE, formatWindow, scheduleWindows } from "@shared/attendance";
import { AUDIT_RETENTION_DAYS } from "@shared/audit";
import { scheduleOf } from "@shared/validation/reports";
import { canAccess, type Module } from "@shared/permissions";
import { PASSWORD_MIN_LENGTH } from "@shared/validation/auth";
import { PageHeader } from "@/components/common/page-header";
import { Badge } from "@/components/ui/badge";
import { Card } from "@/components/ui/card";
import { useCan } from "@/features/auth/use-auth";
import { useSettings } from "@/features/settings/use-settings";

/**
 * Hướng dẫn sử dụng. Mỗi mục gắn với một chức năng (module) và chỉ hiện với vai trò được dùng
 * chức năng đó, để Nhân viên không đọc hướng dẫn cho màn hình họ không mở được.
 */
type Section = { id: string; title: string; module?: Module; body: ReactNode };

const Steps = ({ children }: { children: ReactNode }) => (
  <ol className="ml-5 list-decimal space-y-1.5 marker:font-medium marker:text-muted-foreground">{children}</ol>
);
const Bullets = ({ children }: { children: ReactNode }) => (
  <ul className="ml-5 list-disc space-y-1.5 marker:text-muted-foreground">{children}</ul>
);
const H3 = ({ children }: { children: ReactNode }) => <h3 className="pt-2 font-semibold">{children}</h3>;
const B = ({ children }: { children: ReactNode }) => <strong className="font-semibold text-foreground">{children}</strong>;

function Note({ tone = "tip", children }: { tone?: "tip" | "warn"; children: ReactNode }) {
  const Icon = tone === "tip" ? Lightbulb : TriangleAlert;
  return (
    <div
      className={
        tone === "tip"
          ? "flex gap-2.5 rounded-lg border border-primary/20 bg-primary/5 p-3"
          : "flex gap-2.5 rounded-lg border border-amber-500/30 bg-amber-500/10 p-3"
      }
    >
      <Icon aria-hidden className={tone === "tip" ? "mt-0.5 size-4 shrink-0 text-primary" : "mt-0.5 size-4 shrink-0 text-amber-600"} />
      <div>{children}</div>
    </div>
  );
}

function SimpleTable({ head, rows }: { head: string[]; rows: ReactNode[][] }) {
  return (
    <div className="overflow-x-auto rounded-lg border">
      <table className="w-full text-left text-sm">
        <thead className="bg-muted/60">
          <tr>{head.map((h) => <th key={h} className="px-3 py-2 font-medium">{h}</th>)}</tr>
        </thead>
        <tbody>
          {rows.map((cells, i) => (
            <tr key={i} className="border-t align-top">
              {cells.map((cell, j) => <td key={j} className="px-3 py-2">{cell}</td>)}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

/** Bảng khung giờ chấm công theo giờ làm đang cài đặt. */
function AttendanceWindows() {
  const { data } = useSettings();
  const w = scheduleWindows(data ? scheduleOf(data) : DEFAULT_SCHEDULE);
  return (
    <SimpleTable
      head={["Giờ vào", "Giờ ra", "Công"]}
      rows={[
        [formatWindow(w.checkInMorning), formatWindow(w.checkOutAfternoon), <B key="1">1 công</B>],
        [formatWindow(w.checkInMorning), formatWindow(w.checkOutMorning), "0,5 công (ca sáng)"],
        [formatWindow(w.checkInAfternoon), formatWindow(w.checkOutAfternoon), "0,5 công (ca chiều)"],
        ["Có vào, chưa ra", "", "Chưa tính công (Thiếu giờ ra)"],
      ]}
    />
  );
}

const SECTIONS: Section[] = [
  {
    id: "bat-dau",
    title: "Bắt đầu sử dụng",
    body: (
      <>
        <H3>Đăng nhập và đăng xuất</H3>
        <Steps>
          <li>Mở trang hệ thống, nhập <B>Tên đăng nhập</B> và <B>Mật khẩu</B> do quản trị viên cấp, bấm <B>Đăng nhập</B>.</li>
          <li>Đăng nhập sai nhiều lần liên tiếp sẽ bị tạm khoá một lúc. Hãy chờ rồi thử lại, hoặc nhờ quản trị viên đặt lại mật khẩu.</li>
          <li>Muốn thoát: bấm vào <B>ảnh đại diện</B> ở góc phải trên cùng → <B>Đăng xuất</B>.</li>
        </Steps>
        <H3>Giao diện chung</H3>
        <Bullets>
          <li><B>Menu bên trái</B> chỉ hiện các chức năng bạn được phép dùng. Nút ở góc trái thanh trên cùng thu gọn / mở rộng menu (trên điện thoại, nút này mở menu).</li>
          <li><B>Biểu tượng mặt trăng</B> ở góc phải chuyển giữa giao diện sáng và tối.</li>
          <li>Các danh sách đều có ô <B>tìm kiếm</B>, bộ lọc, sắp xếp bằng cách bấm vào tiêu đề cột và phân trang ở cuối bảng. Bấm vào một dòng để xem chi tiết.</li>
          <li>Hầu hết danh sách có nút <B>Xuất Excel</B>: tải file .xlsx theo đúng bộ lọc đang chọn (tối đa 2.000 dòng).</li>
        </Bullets>
        <H3>Đổi mật khẩu</H3>
        <Steps>
          <li>Bấm ảnh đại diện ở góc phải → <B>Tài khoản của tôi</B>.</li>
          <li>Nhập mật khẩu hiện tại và mật khẩu mới (tối thiểu {PASSWORD_MIN_LENGTH} ký tự), rồi lưu. Sau khi đổi, bạn đăng nhập lại bằng mật khẩu mới.</li>
        </Steps>
        <Note>Lần đầu đăng nhập bằng mật khẩu được cấp, hãy đổi ngay sang mật khẩu của riêng bạn.</Note>
      </>
    ),
  },
  {
    id: "vai-tro",
    title: "Vai trò và quyền hạn",
    body: (
      <>
        <p>Mỗi tài khoản có một vai trò. Vai trò quyết định bạn thấy những menu nào và được làm gì.</p>
        <SimpleTable
          head={["Vai trò", "Được dùng"]}
          rows={[
            [<B key="a">Quản trị (toàn quyền)</B>, "Toàn bộ hệ thống: Tổng quan, Công việc (mọi công việc), Nhân viên, Khách hàng, Sản phẩm, Bao bì, Quản lý kho, Báo cáo, Thu - Chi, Người dùng, Nhóm, Nhật ký hoạt động, Cài đặt."],
            [
              <B key="m">Quản lý</B>,
              "Công việc của nhóm mình (tạo, giao, sửa, đổi mọi trạng thái kể cả Hủy), thêm / bớt thành viên nhóm mình, xem hồ sơ Nhân viên của nhóm mình (không thấy lương, không sửa), Khách hàng của mình và của thành viên nhóm (xem, sửa, xoá, giao người chăm sóc trong nhóm; kể cả khách VIP), Sản phẩm, Bao bì, Quản lý kho (xuất cho khách và thành viên trong nhóm), Báo cáo. Không xoá công việc, không vào Người dùng, Cài đặt.",
            ],
            [
              <B key="e">Nhân viên</B>,
              "Công việc được giao cho mình (Bắt đầu làm, Hoàn thành / Gửi duyệt, gửi yêu cầu hủy), Khách hàng, Sản phẩm và Bao bì (chỉ xem, không thấy giá nhập / đơn giá bao bì), Quản lý kho (Xuất kho, Điều chỉnh; không Nhập kho). Chỉ thấy khách hàng mình được phân công chăm sóc hoặc do mình tạo. Làm việc với khách NPP (VIP) như Quản lý: thêm / đổi hạng VIP, thấy giá NPP, xuất kho cho khách NPP.",
            ],
          ]}
        />
      </>
    ),
  },
  {
    id: "cong-viec",
    title: "Công việc",
    module: "tasks",
    body: (
      <>
        <p>Giao việc và theo dõi tiến độ trên <B>bảng Kanban</B>: 5 cột theo trạng thái <B>Mới → Đang làm → Chờ duyệt → Hoàn thành</B>, và <B>Đã hủy</B>.</p>
        <H3>Tạo và giao việc (Quản trị, Quản lý)</H3>
        <Steps>
          <li>Vào <B>Công việc</B> → <B>Tạo công việc</B>.</li>
          <li>Nhập tiêu đề, mô tả, chọn <B>Người nhận</B>, <B>Độ ưu tiên</B> (Thấp / Trung bình / Cao / Khẩn), ngày bắt đầu và <B>hạn chót</B>.</li>
          <li>Đánh dấu <B>Cần duyệt trước khi hoàn thành</B> nếu muốn kiểm tra kết quả trước khi đóng việc.</li>
        </Steps>
        <Note>Quản lý chỉ giao được cho thành viên trong nhóm mình (và cho chính mình). Nhóm do Quản trị viên lập ở mục <B>Nhóm</B>.</Note>
        <H3>Đổi trạng thái</H3>
        <Bullets>
          <li><B>Kéo thẻ</B> sang cột khác. Trên điện thoại: nhấn giữ thẻ một chút rồi kéo; vuốt ngang để xem các cột. Cột không được thả sẽ mờ đi.</li>
          <li>Hoặc bấm vào thẻ để mở chi tiết, rồi bấm nút như <B>Bắt đầu làm</B>, <B>Hoàn thành</B>, <B>Gửi duyệt</B>.</li>
          <li>Mỗi lần đổi trạng thái có ô <B>Lý do / ghi chú</B> (không bắt buộc), ví dụ "chờ khách xác nhận", "thiếu hàng, dời sang tuần sau". Lý do hiện trong <B>Lịch sử thay đổi</B> của công việc.</li>
        </Bullets>
        <SimpleTable
          head={["Vai trò", "Được chuyển"]}
          rows={[
            [<B key="e">Nhân viên</B>, "Mới → Đang làm → Hoàn thành. Việc cần duyệt: Đang làm → Chờ duyệt. Không được Hủy, chỉ gửi yêu cầu hủy."],
            [<B key="m">Quản lý, Quản trị</B>, "Mọi bước hợp lệ: duyệt Chờ duyệt → Hoàn thành hoặc trả về Đang làm, Hủy, mở lại việc đã xong / đã hủy."],
          ]}
        />
        <H3>Yêu cầu hủy</H3>
        <p>Nhân viên mở công việc → <B>Yêu cầu hủy</B> → nhập lý do. Thẻ hiện nhãn "Xin hủy"; Quản lý mở thẻ và chọn <B>Đồng ý hủy</B> hoặc <B>Từ chối, tiếp tục làm</B>.</p>
        <H3>Theo dõi</H3>
        <Bullets>
          <li>Thẻ hiện tiêu đề, người nhận, hạn chót và độ ưu tiên. Việc đã qua hạn mà chưa xong có nhãn đỏ <B>Quá hạn</B>.</li>
          <li>Lọc theo người nhận, trạng thái, độ ưu tiên, khoảng ngày, hoặc tìm theo tiêu đề / mô tả. Bấm "… quá hạn" ở dòng tóm tắt để chỉ xem việc trễ.</li>
          <li>Mỗi công việc có <B>Lịch sử thay đổi</B>: ai đổi trạng thái, hạn chót, người nhận… và lúc nào.</li>
          <li>Cột Hoàn thành / Đã hủy chỉ hiện việc kết thúc trong 30 ngày gần nhất; lọc theo ngày để xem cũ hơn.</li>
        </Bullets>
      </>
    ),
  },
  {
    id: "retro",
    title: "Retro công việc",
    module: "retro",
    body: (
      <>
        <p>Họp retro theo kỳ với 3 cột: <B>Khúc mắc</B> (hồng), <B>Đang đạt được</B> (xanh lá), <B>Hướng tới</B> (xanh dương). Mỗi ý kiến là một thẻ có nội dung, PIC (người phụ trách, hoặc All cho cả team), tiến độ % (không bắt buộc) và trạng thái Chưa làm / Đang làm / Xong.</p>
        <Bullets>
          <li><B>Chữ to:</B> nút <B>A−</B> / <B>A+</B> ở góc trên đổi cỡ chữ cả trang, máy nhớ lựa chọn cho lần sau.</li>
          <li><B>Thêm ý kiến:</B> mọi người đều thêm được (nút ở cuối mỗi cột). Người chưa có tài khoản thì chọn "Người chưa có tài khoản" và nhập tên.</li>
          <li><B>Sắp xếp / chuyển cột:</B> nhấn giữ tay nắm ở góc phải thẻ rồi kéo; trên điện thoại dùng nút <B>Chuyển cột</B>.</li>
          <li><B>Gộp theo người:</B> trong mỗi cột, ý kiến của cùng một PIC nằm chung dưới tên người đó (kèm số ý và số ý đã xong). Bấm vào tên để thu gọn / mở; máy nhớ nhóm nào đang thu gọn.</li>
          <li><B>Lọc</B> theo PIC và trạng thái; chọn <B>Kỳ retro</B> để xem lại các kỳ cũ.</li>
          <li><B>Tạo công việc</B> (Quản trị, Quản lý): tạo task trong mục Công việc, giao cho PIC và gắn với thẻ; thẻ đã có task thì hiện nút mở task đó thay vì tạo thêm.</li>
          <li><B>Tạo kỳ mới</B> (Quản trị, Quản lý): chọn các ý chưa xong để chép sang; kỳ cũ giữ nguyên.</li>
        </Bullets>
        <Note>Nhân viên sửa được thẻ mình tạo hoặc mình là PIC, không xoá thẻ. Quản trị và Quản lý sửa, xoá mọi thẻ.</Note>
      </>
    ),
  },
  {
    id: "cham-cong",
    title: "Chấm công",
    module: "attendance",
    body: (
      <>
        <p>Mỗi ngày làm việc (thứ 2 đến thứ 7, trừ <B>ngày nghỉ</B> Admin khai báo trong Cài đặt) bấm <B>Chấm vào</B> một lần và <B>Chấm ra</B> một lần ở màn <B>Chấm công</B>. Nút chỉ mở trong khung giờ, theo giờ của hệ thống (đổi giờ điện thoại không có tác dụng). Giờ làm và khung giờ do Admin đặt trong Cài đặt; hiện tại:</p>
        <AttendanceWindows />
        <Bullets>
          <li>Phải kết nối <B>wifi văn phòng</B> mới chấm được (nếu Admin đã khai báo). Thẻ Hôm nay báo bạn có đang ở wifi văn phòng không.</li>
          <li>Tài khoản phải gắn với hồ sơ nhân viên đang làm việc. Chưa gắn thì nhờ Admin gắn ở màn <B>Người dùng</B>.</li>
          <li><B>Bảng công</B> theo kỳ công (tháng làm việc); cột xám là Chủ nhật và ngày nghỉ. Nhân viên thấy của mình, Quản lý thấy cả nhóm mình (xuất được Excel), Admin thấy tất cả. Ô <B>1</B> đủ công, <B>S</B> / <B>C</B> nửa ngày sáng / chiều, <B>!</B> thiếu giờ ra; cột cuối là công thực tế / công chuẩn, số ngày thiếu giờ ra và số ngày vắng.</li>
        </Bullets>
        <Note tone="warn">Bảng công chỉ lưu <B>{ATTENDANCE_RETENTION_DAYS} ngày gần nhất</B>; dữ liệu cũ hơn tự xoá mỗi đêm. Quản lý / Admin cần lưu lâu hơn thì bấm <B>Xuất Excel</B> bảng công mỗi tháng.</Note>
        <Note>Quên chấm hoặc chấm ngoài giờ: báo Admin. Admin bấm vào ô của ngày đó trong bảng công để <B>nhập tay / sửa</B> giờ vào, ra kèm lý do (ghi vào Nhật ký hoạt động), hoặc xoá ngày nhập nhầm.</Note>
      </>
    ),
  },
  {
    id: "tong-quan",
    title: "Tổng quan",
    module: "dashboard",
    body: (
      <>
        <p>Trang đầu tiên sau khi đăng nhập, cho thấy nhanh tình hình kinh doanh.</p>
        <Bullets>
          <li>Chọn khoảng thời gian ở góc phải: <B>7 / 30 / 90 ngày gần nhất</B> hoặc <B>Tùy chọn khoảng ngày</B>. Các con số "trong khoảng đã chọn" và biểu đồ thay đổi theo.</li>
          <li><B>Doanh thu</B> và <B>Lợi nhuận gộp</B> tính từ các phiếu xuất kho cho khách hàng đã xác nhận. Lợi nhuận gộp = doanh thu trừ giá vốn.</li>
          <li><B>Giá trị tồn kho</B> tính theo giá nhập hiện tại của từng sản phẩm.</li>
          <li>Thẻ <B>Sắp hết hàng</B> / <B>Hết hàng</B> và các danh sách bên dưới bấm vào được để đi thẳng tới màn hình liên quan.</li>
        </Bullets>
      </>
    ),
  },
  {
    id: "tong-quan-cua-toi",
    title: "Tổng quan của tôi",
    body: (
      <>
        <p>Mọi tài khoản đều có trang <B>Tổng quan của tôi</B>, chỉ hiện số liệu của <B>chính mình</B>. Quản lý và Nhân viên vào thẳng trang này sau khi đăng nhập.</p>
        <Bullets>
          <li><B>Doanh số của tôi:</B> phiếu xuất đã xác nhận cho khách hàng <B>mình đang chăm sóc</B> (gồm VAT, trừ phiếu đã đảo ngược). Tài khoản chưa gắn hồ sơ nhân viên thì chưa tính doanh số.</li>
          <li><B>Phiếu xuất:</B> phiếu mình lập, gồm phiếu nháp đang chờ xác nhận (khách nhận thì Xác nhận, khách từ chối thì Xoá).</li>
          <li><B>Công việc:</B> việc được giao cho mình: đang làm, quá hạn, đã hoàn thành.</li>
          <li><B>Khách hàng / Khách tiềm năng:</B> khách mình chăm sóc hoặc tự tạo, khách cần gọi lại vì đã quá số ngày chăm sóc trong Cài đặt.</li>
          <li>Chọn khoảng thời gian ở góc phải. Bấm vào từng thẻ để mở màn hình chi tiết.</li>
        </Bullets>
      </>
    ),
  },
  {
    id: "chien-luoc",
    title: "Chiến lược",
    module: "strategy",
    body: (
      <>
        <p>Chiến lược kinh doanh của công ty, mỗi mảng một tab có màu và icon riêng (mặc định: Sale, Chăm sóc khách hàng, Đi thị trường / Đại lý, Marketing, Sản phẩm & nguồn hàng OEM). Mọi người xem được; chỉ Quản trị viên sửa.</p>
        <Bullets>
          <li><B>Mô tả chiến lược:</B> định hướng của mảng đó.</li>
          <li><B>Quy trình:</B> bảng các bước làm việc, cột riêng cho <B>NPP / Đại lý / Khách lẻ</B> (vd tab Sale có sẵn quy trình tìm kiếm khách hàng 6 bước: liên hệ → phân loại → gửi mẫu → lấy đánh giá → liên hệ lại → ký hợp đồng). Bước giống nhau cho mọi loại khách hiện "Áp dụng chung"; bước tùy chọn có nhãn "Tùy chọn". Quản trị thêm, sửa, đổi thứ tự (Lên trên / Xuống dưới) và xoá bước.</li>
          <li><B>Mục tiêu & KPI:</B> chỉ tiêu, kết quả đã đạt và đơn vị (vd 500 triệu, 30 đại lý, 20%), kèm thanh tiến độ. Nhận số thập phân như 12,5.</li>
          <li><B>Kế hoạch hành động:</B> việc cần làm, người phụ trách, hạn; tích ô để đánh dấu xong. Việc quá hạn hiện chữ đỏ.</li>
        </Bullets>
        <H3>Quản trị: quản lý tab</H3>
        <Steps>
          <li>Bấm <B>Quản lý tab</B>: kéo biểu tượng ⋮⋮ để sắp xếp (lưu ngay), bấm con mắt để <B>ẩn / hiện</B>, bút chì để <B>đổi tên, màu, icon</B>, thùng rác để <B>xoá</B>.</li>
          <li><B>Thêm tab</B> mới ở cuối cửa sổ (tối đa 20 tab).</li>
        </Steps>
        <Note tone="warn">Xoá tab xoá luôn mục tiêu và kế hoạch của tab. Nếu chỉ tạm ngưng, hãy ẩn tab: nhân viên không thấy nhưng nội dung vẫn còn.</Note>
      </>
    ),
  },
  {
    id: "nhan-vien",
    title: "Nhân viên",
    module: "employees",
    body: (
      <>
        <H3>Thêm nhân viên</H3>
        <Steps>
          <li>Vào <B>Nhân viên</B> → bấm <B>Thêm nhân viên</B>.</li>
          <li>Nhập họ tên, chức vụ, số điện thoại, email, ngày vào làm, lương cơ bản và trạng thái.</li>
          <li><B>Mã nhân viên</B> có thể để trống, hệ thống tự sinh dạng NV0001, NV0002…</li>
        </Steps>
        <H3>Theo dõi và cập nhật</H3>
        <Bullets>
          <li>Trạng thái: <B>Đang làm việc</B>, <B>Tạm nghỉ</B>, <B>Đã nghỉ việc</B>. Lọc danh sách theo trạng thái để xem nhanh.</li>
          <li>Cửa sổ chi tiết có mục <B>Khách hàng phụ trách</B>: các khách nhân viên này đang chăm sóc.</li>
          <li>Nhân viên muốn đăng nhập hệ thống cần có tài khoản riêng, tạo ở mục <B>Người dùng</B>.</li>
        </Bullets>
        <Note tone="warn">Xoá là xoá hẳn, không khôi phục được. Khách hàng và khách tiềm năng họ phụ trách trở về "Chưa phân công". Nhân viên đã nhận hàng trên phiếu xuất kho thì không xoá được; nếu nhân viên nghỉ việc, hãy đổi trạng thái thay vì xoá.</Note>
        <Note>Quản lý (trưởng nhóm) chỉ thấy hồ sơ của mình và thành viên nhóm mình, không thấy lương, không thêm / sửa / xoá. Thêm, sửa, xoá hồ sơ chỉ Quản trị làm.</Note>
      </>
    ),
  },
  {
    id: "khach-hang",
    title: "Khách hàng",
    module: "customers",
    body: (
      <>
        <H3>Thêm khách hàng</H3>
        <Steps>
          <li>Vào <B>Khách hàng</B> → <B>Thêm khách hàng</B>.</li>
          <li>Chọn loại <B>Cá nhân</B> hoặc <B>Doanh nghiệp</B> (doanh nghiệp nên nhập mã số thuế), nhập tên, điện thoại, email, địa chỉ.</li>
          <li>Chọn <B>Hạng khách hàng</B> và <B>Nhân viên chăm sóc</B> (không bắt buộc). Mã khách hàng để trống sẽ tự sinh dạng KH0001…</li>
        </Steps>
        <H3>Hạng khách hàng và giá bán</H3>
        <SimpleTable
          head={["Hạng", "Dành cho", "Giá tự điền khi xuất kho"]}
          rows={[
            [<B key="v">VIP</B>, "Nhà phân phối", "Giá phân phối"],
            [<B key="n">Bình thường</B>, "Đại lý (mặc định cho khách mới)", "Giá đại lý"],
            [<B key="b">Cơ bản</B>, "Khách lẻ", "Giá khách lẻ"],
          ]}
        />
        <H3>Ghi chú và chăm sóc</H3>
        <Bullets>
          <li>Trong cửa sổ chi tiết khách hàng có thể thêm <B>ghi chú</B> (lần gọi điện, yêu cầu, hẹn giao…) để cả nhóm cùng theo dõi.</li>
          <li>Lọc danh sách theo nhân viên chăm sóc, hoặc sắp xếp cột Hạng để đưa nhà phân phối lên đầu.</li>
          <li>Nhân viên tạo khách mới thì khách tự được giao cho chính họ; chỉ quản trị viên phân công lại được.</li>
        </Bullets>
      </>
    ),
  },
  {
    id: "khach-tiem-nang",
    title: "Khách tiềm năng (từ quảng cáo)",
    module: "leads",
    body: (
      <>
        <p>Nơi gom khách lấy được từ quảng cáo (Facebook, Zalo, TikTok…) để chăm sóc trước khi thành khách hàng chính thức.</p>
        <H3>Thêm khách</H3>
        <Steps>
          <li>Vào <B>Khách tiềm năng</B> → <B>Thêm khách</B>: nhập tên, <B>số điện thoại</B> (bắt buộc), địa chỉ, ghi chú.</li>
          <li>Chọn <B>Loại</B> (NPP / Đại lý / Khách lẻ), <B>mức độ tiềm năng</B> (Cao / Trung bình / Thấp) và <B>nguồn</B> quảng cáo nếu biết.</li>
          <li><B>Ngày bắt đầu chăm sóc</B>: để trống khi chưa liên hệ được khách, khách ở trạng thái <B>Chưa liên hệ</B>. Khi gọi được, bấm <B>Bắt đầu chăm sóc</B> (lấy ngày hôm nay) hoặc điền ngày, khách chuyển sang <B>Đang chăm sóc</B>.</li>
          <li>Mỗi lần <B>cập nhật ghi chú</B> (ghi nội dung mới), ngày bắt đầu chăm sóc tự đổi thành <B>hôm nay</B>: khách Chưa liên hệ chuyển Đang chăm sóc, nhãn "Cần xử lý" tính lại từ hôm nay. Nếu cùng lúc bạn tự sửa ngày thì giữ ngày bạn chọn; xoá trắng ghi chú thì không đổi ngày.</li>
          <li><B>PIC</B>: Quản lý, Quản trị chọn nhân viên chăm sóc; Nhân viên tự nhập thì khách tự giao cho chính mình.</li>
        </Steps>
        <Note>Số điện thoại đã có trong khách tiềm năng hoặc đã là khách hàng sẽ bị báo trùng, kèm tên và người đang phụ trách, để hai người không cùng gọi một khách.</Note>
        <H3>Khi khách đồng ý mua: Thêm vào danh sách</H3>
        <Steps>
          <li>Mở khách → <B>Thêm vào danh sách</B> (hoặc nút "Thêm vào DS" trên dòng), chọn Cá nhân / Doanh nghiệp.</li>
          <li>Hệ thống tạo khách hàng mới ở mục <B>Khách hàng</B>: giữ hạng (giá bán theo NPP / Đại lý / Khách lẻ), nhân viên chăm sóc = PIC, chuyển ghi chú sang. Hồ sơ tiềm năng chuyển "Đã thành khách" và giữ lại làm lịch sử.</li>
        </Steps>
        <H3>Khi không chốt được</H3>
        <p>Bấm <B>Không thành công</B> và ghi lý do (chê giá, đã mua bên khác…). Có thể <B>Mở lại</B> để chăm sóc tiếp. Thẻ phía trên cho biết số khách chưa liên hệ, đang chăm sóc, đã thành khách, không thành công và <B>tỷ lệ chuyển đổi</B>.</p>
        <H3>Màu trên danh sách và khách Cần xử lý</H3>
        <Bullets>
          <li>Mỗi dòng được tô màu theo trạng thái: <B>trắng</B> = Chưa liên hệ, <B>xanh dương</B> = Đang chăm sóc, <B>đỏ có vạch bên trái</B> = Cần xử lý, <B>xanh lá</B> = Đã thành khách, <B>xám</B> = Không thành công.</li>
          <li><B>Cần xử lý</B>: khách đang chăm sóc đã qua số ngày cài đặt (mặc định 2 ngày) kể từ ngày bắt đầu chăm sóc mà chưa thành khách. Ví dụ gọi lần đầu ngày 1 thì từ ngày 3 khách hiện nhãn đỏ "Cần xử lý · 2 ngày".</li>
          <li>Bấm thẻ <B>Cần xử lý</B> phía trên để lọc ra các khách này. Gọi lại rồi <B>Thêm vào danh sách</B> nếu khách mua, bấm <B>Không thành công</B> nếu muốn giữ lại số liệu, hoặc bấm <B>Xoá</B> (nút đỏ trên dòng) nếu khách không còn tiềm năng.</li>
          <li>Số ngày cảnh báo do Quản trị chỉnh ở <B>Cài đặt → Khách tiềm năng</B>.</li>
        </Bullets>
        <H3>Đếm khách nhập trong tháng</H3>
        <p>Ở ô <B>Khoảng thời gian</B> chọn <B>Tháng này</B> (hoặc Hôm nay, Tháng trước, 30 ngày gần nhất, Tùy chọn khoảng ngày). Mặc định lọc <B>theo ngày nhập</B> (ngày khách được thêm vào hệ thống); đổi ô bên cạnh sang <B>theo ngày bắt đầu CS</B> nếu muốn xem khách bắt đầu chăm sóc trong khoảng đó. Dòng phía trên bảng cho biết có bao nhiêu khách, tính cùng các bộ lọc khác đang chọn. Chọn lại <B>Mọi thời gian</B> để bỏ lọc.</p>
        <Note>Nhân viên chỉ thấy khách mình phụ trách hoặc tự nhập. Chỉ Quản lý và Quản trị được xoá khách tiềm năng.</Note>
      </>
    ),
  },
  {
    id: "san-pham",
    title: "Sản phẩm",
    module: "products",
    body: (
      <>
        <Note>Tài khoản <B>Nhân viên</B> chỉ xem sản phẩm và danh mục: không thêm, sửa, xoá được, và không thấy <B>giá nhập</B> (cả cột Giá trị tồn, đơn giá phiếu nhập và file Excel).</Note>
        <H3>Danh mục</H3>
        <p>Nhóm sản phẩm theo danh mục (ví dụ: Thiết bị điện tử, Điện gia dụng) để lọc và xem báo cáo. Quản lý danh mục ngay trên màn hình <B>Sản phẩm</B>.</p>
        <H3>Thêm sản phẩm</H3>
        <Steps>
          <li>Vào <B>Sản phẩm</B> → <B>Thêm sản phẩm</B>.</li>
          <li>Nhập mã SKU, tên, danh mục, thương hiệu, đơn vị tính (Cái, Chiếc, Bộ, Mét…), thời gian bảo hành.</li>
          <li>Nhập <B>giá nhập</B> và ba mức giá bán: <B>Giá phân phối</B>, <B>Giá đại lý</B>, <B>Giá khách lẻ</B>. Để trống giá phân phối / đại lý nghĩa là bằng giá lẻ.</li>
          <li>Đặt <B>Số lượng tồn tối thiểu</B>: khi tồn kho xuống bằng hoặc thấp hơn mức này, sản phẩm được báo "Sắp hết hàng".</li>
        </Steps>
        <Note>Số lượng tồn không sửa trực tiếp trên sản phẩm. Tồn kho chỉ thay đổi qua phiếu nhập, xuất hoặc điều chỉnh ở mục <B>Quản lý kho</B>.</Note>
        <H3>Bảng giá PDF</H3>
        <Steps>
          <li>Ở <B>Sản phẩm</B>, lọc theo danh mục hoặc tìm kiếm nếu chỉ cần một phần hàng (bỏ lọc để lấy toàn bộ), rồi bấm <B>Bảng giá</B>.</li>
          <li>Chọn kiểu bảng giá: <B>Đầy đủ</B> (Giá NPP, Giá đại lý, Giá niêm yết, ghi "Lưu hành nội bộ"), <B>NPP</B> (Giá NPP và Giá niêm yết), <B>Đại lý</B> (Giá đại lý và Giá niêm yết) hoặc <B>Giá niêm yết</B>.</li>
          <li>Xem trước ngay trên màn hình, bấm <B>In</B> hoặc <B>Tải PDF</B> để gửi khách.</li>
        </Steps>
        <Note>Bảng giá chỉ gồm sản phẩm <B>đang kinh doanh</B>, nhóm theo danh mục. Giá đại lý / NPP để trống được in bằng giá niêm yết (giá khách lẻ).</Note>
        <p>Xoá sản phẩm là xoá hẳn, không khôi phục được. Sản phẩm đã có giao dịch kho thì không xoá được: đổi trạng thái sang <B>Ngừng kinh doanh</B> để giữ lại lịch sử.</p>
      </>
    ),
  },
  {
    id: "bao-bi",
    title: "Bao bì",
    module: "packaging",
    body: (
      <>
        <p>Quản lý thùng, hộp, tem, xốp… dùng để đóng gói sản phẩm. Kho bao bì <B>tách riêng</B> với kho hàng hoá nên không ảnh hưởng tồn kho sản phẩm, doanh thu hay báo cáo. Chi phí bao bì đã được tính trong <B>giá nhập</B> sản phẩm.</p>
        <H3>Khai báo bao bì</H3>
        <Steps>
          <li>Vào <B>Bao bì</B> → <B>Thêm bao bì</B>: tên, đơn vị tính (Cái, Hộp, Thùng, Cuộn, Mét…), đơn giá, nhà cung cấp và <B>tồn tối thiểu</B> (còn ít hơn hoặc bằng số này thì báo Sắp hết).</li>
          <li>Mã bao bì để trống thì hệ thống tự tạo (BB0001, BB0002…).</li>
        </Steps>
        <H3>Nhập, xuất dùng, kiểm kê</H3>
        <Bullets>
          <li><B>Nhập bao bì</B> khi mua về: nhập số lượng và đơn giá lần nhập. Đơn giá của bao bì tự cập nhật theo giá mới nhất.</li>
          <li><B>Xuất dùng</B> khi lấy bao bì ra đóng gói (ghi chú lô hàng). Xuất hàng hoá ở Quản lý kho <B>không tự trừ</B> bao bì.</li>
          <li><B>Kiểm kê</B> khi đếm thực tế: nhập số đếm được, hệ thống ghi phần chênh lệch.</li>
          <li>Không xuất quá số đang tồn. Lịch sử nhập / xuất không sửa, không xoá; ghi sai thì dùng Kiểm kê để chỉnh lại.</li>
        </Bullets>
        <H3>Định mức bao bì cho sản phẩm</H3>
        <Steps>
          <li>Mở sản phẩm ở mục <B>Sản phẩm</B> → phần <B>Bao bì đi kèm</B> → <B>Sửa định mức</B>.</li>
          <li>Chọn bao bì và số lượng dùng cho <B>1 đơn vị sản phẩm</B> (được nhập số lẻ, ví dụ 0,5 mét băng keo).</li>
          <li>Hệ thống tính <B>chi phí bao bì</B> trên mỗi sản phẩm và giá hàng chưa gồm bao bì (giá nhập trừ chi phí bao bì) để đối chiếu.</li>
        </Steps>
        <Note>Nhân viên chỉ xem bao bì, tồn và định mức, không thấy đơn giá. Chỉ xoá được bao bì chưa có lịch sử nhập / xuất và chưa nằm trong định mức sản phẩm nào.</Note>
      </>
    ),
  },
  {
    id: "bang-gia",
    title: "Bảng giá & Chiết khấu",
    module: "pricing",
    body: (
      <>
        <p>Giá bán theo loại khách, giá vốn, lợi nhuận và chiết khấu NPP theo giá trị đơn. Giá niêm yết, giá đại lý, giá NPP ở đây cũng chính là giá của sản phẩm khi lập phiếu xuất kho.</p>
        <Bullets>
          <li><B>Bảng giá:</B> giá niêm yết (khách lẻ), giá đại lý, giá NPP của từng mẫu. Quản trị <B>Thêm mẫu</B> (chọn sản phẩm đã có ở màn Sản phẩm), <B>Sửa giá</B> và <B>Ngừng bán</B> / Bán lại. Cả ba giá (niêm yết, đại lý, NPP) đều nhập tay trong <B>Sửa giá</B>; phiếu xuất kho cho Đại lý dùng đúng giá đại lý đã nhập. Các bảng có cột <B>Danh mục</B> và ô <B>lọc theo danh mục</B> (giữ nguyên khi chuyển tab; file Excel / PDF xuất theo danh mục đang lọc).</li>
          <li><B>Xuất PDF theo danh mục</B> (mọi vai trò): chọn danh mục (hoặc tất cả, nhóm theo danh mục) và kiểu bảng giá (Đầy đủ, NPP, Đại lý, Giá niêm yết), xem trước rồi in hoặc tải PDF. Chỉ có các mẫu đang kinh doanh trong Bảng giá, không có giá vốn.</li>
          <li><B>Xuất Excel cho khách</B> (mọi vai trò): chọn bảng giá NPP / Đại lý / Khách lẻ, % chiết khấu ban đầu và tên khách. File chỉ có giá bán, không có giá vốn. Khách mở file sửa được các ô màu vàng (% chiết khấu chung, % từng dòng, số lượng); giá sau chiết khấu, thành tiền và tổng cộng tự tính lại. Các ô khác được khoá để tránh sửa nhầm giá.</li>
          <li><B>Tính báo giá:</B> chọn loại khách (NPP, Đại lý, Khách lẻ), mẫu và số lượng. Khách NPP tự được chiết khấu theo tiền hàng trước chiết khấu (vd từ 50 triệu được 5%), kèm gợi ý mua thêm bao nhiêu để lên mức kế tiếp. Ô <B>Chiết khấu (%)</B> để trống là dùng mức tự động; nhập % thì dùng % đó thay cho mức tự động, áp cho mọi loại khách. Có thể tick tính VAT.</li>
          <li><B>Giá vốn & lợi nhuận</B> (chỉ Quản trị): giá gốc = giá bóng + vỏ hộp + vỏ thùng (nếu bật) + vận hành + vận chuyển; lợi nhuận và % lợi nhuận ở giá NPP, đại lý, khách lẻ.</li>
          <li><B>Chiết khấu</B> (chỉ Quản trị): sửa các mức chiết khấu NPP; bảng % lợi nhuận của từng mẫu ở mỗi mức (ô đỏ là bán lỗ) và cột <B>chiết khấu tối đa để hoà vốn</B>.</li>
          <li><B>Thông số chung</B> và <B>Lịch sử</B> (chỉ Quản trị): chi phí vận hành, vận chuyển, bật / tắt vỏ thùng; mọi lần sửa giá đều ghi ai sửa, lúc nào, giá cũ và giá mới.</li>
        </Bullets>
        <Note>Chỉ Quản trị có toàn quyền. Quản lý và Nhân viên chỉ xem giá bán, xuất bảng giá và tính báo giá. Khi một dòng bán dưới giá gốc, họ chỉ thấy <B>Cần Quản trị duyệt</B>, không thấy giá vốn hay lợi nhuận.</Note>
      </>
    ),
  },
  {
    id: "kho",
    title: "Quản lý kho",
    module: "inventory",
    body: (
      <>
        <p>Màn hình <B>Quản lý kho</B> có 3 thẻ: <B>Tồn kho</B> (số lượng và giá trị tồn từng sản phẩm), <B>Lịch sử giao dịch</B> (tất cả phiếu) và <B>Cảnh báo</B> (sản phẩm sắp hết / hết hàng).</p>
        <H3>Nhập kho (hàng về) — Quản lý, Quản trị</H3>
        <p>Tài khoản <B>Nhân viên</B> không nhập kho (đơn giá phiếu nhập là giá nhập): không có nút Nhập kho, chỉ xem được phiếu nhập (không kèm giá), không xác nhận, hủy hay đảo ngược phiếu nhập.</p>
        <Steps>
          <li>Bấm <B>Nhập kho</B> ở góc phải.</li>
          <li>Chọn ngày, ghi <B>Tham chiếu</B> nếu có (số hoá đơn, số phiếu của nhà cung cấp…).</li>
          <li>Thêm từng dòng sản phẩm: chọn sản phẩm, nhập số lượng và đơn giá nhập.</li>
          <li>Bấm <B>Lưu và xác nhận</B> để cộng vào tồn kho ngay, hoặc <B>Lưu nháp</B> nếu chưa chắc chắn.</li>
        </Steps>
        <H3>Xuất kho (bán hàng / giao hàng)</H3>
        <Steps>
          <li>Bấm <B>Xuất kho</B>, chọn <B>Người nhận</B>: một khách hàng hoặc một nhân viên (ví dụ xuất hàng mẫu, hàng dùng nội bộ).</li>
          <li>Thêm sản phẩm và số lượng. <B>Đơn giá tự điền theo hạng của khách</B> (VIP → giá phân phối, Bình thường → giá đại lý, Cơ bản → giá lẻ; xuất cho nhân viên dùng giá lẻ).</li>
          <li>Có thể gõ giá khác cho một dòng. Muốn quay về giá theo hạng, xoá trống ô đơn giá.</li>
          <li><B>Chiết khấu (không bắt buộc):</B> chỉ dùng cho khách đặc biệt, áp cho <B>cả hoá đơn</B>. Ở cuối phiếu chọn <B>%</B> (ví dụ 5 hoặc 2,5) hoặc <B>đ</B> (số tiền), để trống nếu không chiết khấu. Chiết khấu trừ vào tiền hàng <B>trước khi tính VAT</B>; chiết khấu theo % tự tính lại khi sửa số lượng hay đơn giá. Phiếu, file PDF và báo cáo doanh thu đều tính theo số tiền sau chiết khấu. Xuất cho nhân viên không có chiết khấu.</li>
          <li><B>Thuế VAT:</B> tick <B>Tính thuế VAT</B> ở cuối phiếu (nhập kho và xuất kho). Đơn giá là giá chưa thuế, VAT cộng thêm: phiếu hiện Tiền hàng, Tiền VAT và Tổng thanh toán. Thuế suất và việc tick sẵn cho phiếu mới chỉnh ở <B>Cài đặt → Thuế VAT</B>; phiếu đã lập giữ nguyên thuế suất lúc lập. Doanh thu và lợi nhuận gộp tính <B>gồm VAT</B> (tổng thanh toán), quyết toán thuế làm riêng; Tổng quan hiện kèm phần VAT đầu ra và đầu vào để đối chiếu.</li>
          <li><B>Lưu và xác nhận</B> để trừ tồn kho. Không đủ hàng thì hệ thống báo lỗi và không trừ gì cả.</li>
          <li>Chưa chắc khách nhận hàng thì bấm <B>Lưu nháp</B>: mở phiếu nháp → <B>Xem trước phiếu</B> / <B>In phiếu xuất kho (PDF)</B> để in mang đi giao (bản in có chữ chìm "BẢN NHÁP"). Khách nhận thì bấm <B>Xác nhận phiếu</B>; khách từ chối nhận thì bấm <B>Xoá phiếu</B>.</li>
        </Steps>
        <H3>Điều chỉnh (kiểm kê, hàng hỏng, thất lạc)</H3>
        <Steps>
          <li>Bấm <B>Điều chỉnh</B>, nhập <B>Lý do điều chỉnh</B> (bắt buộc).</li>
          <li>Với từng sản phẩm, nhập số lượng chênh lệch: <B>số dương</B> để cộng thêm, <B>số âm</B> để trừ bớt. Ví dụ kiểm kê thiếu 2 cái thì nhập -2.</li>
        </Steps>
        <H3>Phiếu nháp, xác nhận, huỷ và đảo ngược</H3>
        <SimpleTable
          head={["Trạng thái", "Ý nghĩa", "Làm được gì"]}
          rows={[
            [<B key="d">Nháp</B>, "Chưa ảnh hưởng tồn kho.", "Xem / in phiếu (khách hàng), Sửa lại, Xác nhận, Huỷ phiếu, hoặc Xoá phiếu (xoá hẳn, vd khách từ chối nhận)."],
            [<B key="c">Đã xác nhận</B>, "Đã cộng / trừ tồn kho. Không sửa được nữa.", "Đảo ngược phiếu nếu lập sai hoặc khách trả lại hàng. Riêng phiếu xuất, Quản trị viên được Xoá phiếu (tồn kho tự cộng lại, nhật ký vẫn ghi lại)."],
            [<B key="x">Đã huỷ</B>, "Phiếu nháp bị bỏ, không bao giờ ảnh hưởng tồn kho.", "Chỉ xem."],
          ]}
        />
        <p className="pt-1">
          <B>Đảo ngược phiếu</B>: mở phiếu đã xác nhận → <B>Đảo ngược phiếu</B> → nhập lý do. Hệ thống tạo một phiếu đảo ngược trả tồn kho về như trước, phiếu gốc vẫn được giữ để đối chiếu. Sau đó lập lại phiếu đúng.
        </p>
        <H3>Đánh dấu đã đóng gói, gửi hàng</H3>
        <Bullets>
          <li>Ở tab <B>Phiếu xuất kho</B>, cột <B>Gửi hàng</B> có ô tích cho mỗi phiếu xuất <B>đã xác nhận</B>: màu vàng là <B>Chưa gửi</B>, màu xanh là <B>Đã gửi</B>. Đóng gói và gửi hàng xong thì tích ngay để người khác không gửi trùng.</li>
          <li>Rê chuột vào ô (hoặc mở phiếu) để xem ai đánh dấu và lúc nào. Lỡ tay tích nhầm thì bỏ tích, hệ thống hỏi lại trước khi chuyển về Chưa gửi. Mọi lần tích / bỏ tích đều ghi vào nhật ký.</li>
          <li>Dùng bộ lọc <B>Chưa gửi hàng</B> để xem các đơn đã xuất kho nhưng còn chờ đóng gói. Phiếu nháp chưa trừ kho nên chưa tích được.</li>
        </Bullets>
        <H3>In phiếu xuất kho (PDF)</H3>
        <Bullets>
          <li>Mở một phiếu xuất kho <B>đã xác nhận, giao cho khách hàng</B> → bấm <B>In phiếu xuất kho (PDF)</B>.</li>
          <li>File PDF khổ A4 theo mẫu chứng từ, lấy tên, địa chỉ, MST và logo công ty từ mục <B>Cài đặt</B>, có số tiền viết bằng chữ và chỗ ký.</li>
          <li>Phiếu xuất cho nhân viên và phiếu đã đảo ngược không in được vì không phải doanh thu.</li>
        </Bullets>
        <Note tone="warn">Phiếu xuất kho PDF là chứng từ nội bộ, không thay thế hoá đơn điện tử (GTGT).</Note>
      </>
    ),
  },
  {
    id: "bao-cao",
    title: "Báo cáo",
    module: "reports",
    body: (
      <>
        <p>Có 4 thẻ báo cáo: <B>Kho</B>, <B>Sản phẩm</B>, <B>Khách hàng</B>, <B>Nhân viên</B>.</p>
        <Steps>
          <li>Chọn thẻ cần xem và khoảng thời gian (7 / 30 / 90 ngày hoặc tự chọn).</li>
          <li>Xem các con số tổng hợp và biểu đồ: nhập / xuất kho, biến động tồn, giá trị tồn theo danh mục, khách hàng mới, nhân viên vào làm…</li>
          <li>Bấm <B>Xuất Excel</B> để tải dữ liệu chi tiết. Trong file, số tiền và ngày là dữ liệu thật nên cộng, lọc, sắp xếp được ngay.</li>
        </Steps>
      </>
    ),
  },
  {
    id: "thu-chi",
    title: "Thu - Chi",
    module: "cashbook",
    body: (
      <>
        <p>Sổ thu chi nội bộ cho các khoản <B>ngoài phiếu kho</B>: tiền điện, tiền nước, tiền mạng, thuê mặt bằng, lương… Chỉ tài khoản <B>Admin</B> thấy mục này. Doanh thu bán hàng và tiền nhập hàng theo phiếu kho vẫn xem ở <B>Báo cáo</B>.</p>
        <H3>Ghi một khoản</H3>
        <Steps>
          <li>Danh sách chia 2 bảng: <B>Khoản thu</B> và <B>Khoản chi</B> (đặt cạnh nhau trên màn hình rộng), mỗi bảng có tổng của kỳ và phân trang riêng.</li>
          <li>Bấm <B>Ghi khoản chi</B> (hoặc <B>Ghi khoản thu</B>) trên đầu bảng tương ứng, chọn danh mục, nhập số tiền, ngày, hình thức (Tiền mặt / Chuyển khoản) và ghi chú (ví dụ số hoá đơn, tháng).</li>
          <li>Bấm vào một dòng để sửa; xoá ở nút ⋯ cuối dòng.</li>
        </Steps>
        <H3>Xem theo kỳ</H3>
        <Bullets>
          <li>Chọn kỳ: <B>Tháng này</B> (mặc định), Tháng trước, Năm nay, 30 ngày gần nhất hoặc tự chọn khoảng ngày (tối đa 366 ngày).</li>
          <li>Ba thẻ phía trên là <B>Tổng thu</B>, <B>Tổng chi</B> và <B>Thu - Chi</B> của kỳ. Bên dưới là tổng theo từng danh mục; bấm một danh mục để lọc danh sách.</li>
          <li><B>Xuất Excel</B> theo đúng kỳ và bộ lọc đang chọn (khoản chi ghi số âm).</li>
        </Bullets>
        <H3>Danh mục</H3>
        <p>Bấm <B>Danh mục</B> để thêm hoặc đổi tên danh mục thu / chi. Có sẵn Tiền điện, Tiền nước, Tiền mạng, Thuê mặt bằng, Lương nhân viên, Vận chuyển, Văn phòng phẩm, Chi khác, Thu bán hàng ngoài phiếu, Thu khác. Chỉ xoá được danh mục chưa có khoản nào.</p>
      </>
    ),
  },
  {
    id: "nguoi-dung",
    title: "Người dùng (tài khoản đăng nhập)",
    module: "users",
    body: (
      <>
        <Steps>
          <li>Vào <B>Người dùng</B> → <B>Thêm tài khoản</B>: nhập tên đăng nhập, tên hiển thị, mật khẩu ban đầu và chọn <B>Vai trò</B>.</li>
          <li>Với tài khoản Nhân viên, chọn <B>Nhân viên gắn với tài khoản</B> để họ thấy đúng các khách mình phụ trách. Mỗi nhân viên có tối đa một tài khoản.</li>
          <li>Gửi tên đăng nhập và mật khẩu ban đầu cho người dùng, dặn họ đổi mật khẩu sau lần đăng nhập đầu.</li>
        </Steps>
        <Bullets>
          <li><B>Khoá</B> tài khoản khi có người nghỉ việc: bấm sửa tài khoản và tắt trạng thái hoạt động (danh sách sẽ hiện "Đã khoá"). Khoá giữ lại tên người đã thao tác trong nhật ký và trên các bản ghi.</li>
          <li><B>Xoá</B> tài khoản tạo nhầm hoặc không còn dùng: bấm <B>Xoá</B> rồi xác nhận. Tài khoản Admin không xoá được (không có nút Xoá). Tài khoản đã thao tác trên phiếu kho hoặc đang được giao công việc cũng không xoá được, khi đó hãy khoá tài khoản.</li>
          <li><B>Đặt lại mật khẩu</B> khi người dùng quên. Họ sẽ bị đăng xuất khỏi mọi thiết bị.</li>
          <li>Hệ thống luôn giữ ít nhất một quản trị viên đang hoạt động; bạn không thể tự khoá hay tự hạ quyền chính mình.</li>
        </Bullets>
      </>
    ),
  },
  {
    id: "nhom",
    title: "Nhóm",
    module: "teams",
    body: (
      <>
        <H3>Quản trị: lập và sửa nhóm</H3>
        <Steps>
          <li>Vào <B>Nhóm</B> → <B>Tạo nhóm</B> (hoặc <B>Sửa</B> nhóm có sẵn): đặt tên, chọn <B>Trưởng nhóm</B>.</li>
          <li>Trưởng nhóm chọn được mọi tài khoản đang hoạt động. Nếu người đó đang là Nhân viên, khi lưu sẽ <B>tự được nâng lên Quản lý</B> (form ghi rõ trước khi lưu).</li>
          <li>Tích chọn <B>thành viên</B>. Danh sách gồm cả nhân viên <B>chưa có tài khoản</B>: tích vào thì nhập tên đăng nhập (đã gợi ý sẵn) và mật khẩu ban đầu, hệ thống tạo tài khoản Nhân viên cho họ khi lưu (tối đa 3 người mỗi lần lưu).</li>
        </Steps>
        <H3>Quản lý: thêm / bớt thành viên nhóm mình</H3>
        <p>Vào <B>Nhóm</B> → <B>Thành viên</B>. Chỉ chọn được người đã có tài khoản; nhân viên chưa có tài khoản cần nhờ Quản trị tạo. Quản lý không đổi trưởng nhóm, không tạo hay xoá nhóm.</p>
        <p>Là trưởng nhóm, Quản lý còn: xem hồ sơ <B>Nhân viên</B> của thành viên; xem, sửa, xoá và giao lại <B>Khách hàng</B> mà thành viên đang chăm sóc hoặc đã tạo; <B>xuất kho</B> cho các khách đó và cấp phát cho thành viên. Bớt một người khỏi nhóm thì các quyền này với người đó mất ngay.</p>
        <Note>Mỗi người chỉ thuộc một nhóm. Nhân viên đã nghỉ việc không hiện trong danh sách. Xoá nhóm không xoá công việc đã giao.</Note>
      </>
    ),
  },
  {
    id: "nhat-ky",
    title: "Nhật ký hoạt động",
    module: "audit",
    body: (
      <>
        <p>Ghi lại ai đã làm gì, lúc nào: đăng nhập, thêm / sửa / xoá dữ liệu, lập / xác nhận / huỷ / đảo ngược phiếu kho, đổi mật khẩu, quản lý tài khoản.</p>
        <Bullets>
          <li>Lọc theo người thao tác, loại đối tượng và khoảng ngày; xuất Excel khi cần lưu trữ.</li>
          <li>Trong cửa sổ chi tiết của từng nhân viên, khách hàng, sản phẩm… có mục <B>Lịch sử thay đổi</B> của riêng bản ghi đó.</li>
        </Bullets>
        <Note tone="warn">Nhật ký chỉ giữ {AUDIT_RETENTION_DAYS} ngày gần nhất. Cần lưu lâu hơn thì xuất Excel định kỳ trước khi dữ liệu cũ bị xoá.</Note>
      </>
    ),
  },
  {
    id: "cai-dat",
    title: "Cài đặt",
    module: "settings",
    body: (
      <>
        <p>Nhập thông tin công ty: <B>Tên ứng dụng</B> (hiện ở góc trên menu), <B>Tên công ty</B>, địa chỉ, số điện thoại, mã số thuế và <B>Logo</B>.</p>
        <p>Các thông tin này được in lên phiếu xuất kho PDF, nên hãy điền đầy đủ và chính xác trước khi in phiếu cho khách.</p>
        <p><B>Khách tiềm năng → Cảnh báo sau (ngày)</B>: khách đang chăm sóc quá số ngày này kể từ ngày bắt đầu chăm sóc mà chưa thành khách sẽ hiện màu đỏ "Cần xử lý" (mặc định 2, từ 1 đến 90 ngày).</p>
        <p><B>Chấm công</B>: tick <B>Sử dụng chức năng Chấm công</B> để hiện menu Chấm công cho mọi người (bỏ tick thì ẩn, dữ liệu vẫn giữ). Đặt <B>tháng làm việc (kỳ công)</B> bắt đầu từ ngày nào (vd ngày 15: kỳ tháng 11 là 15/10–14/11; ngày 1 là theo tháng dương lịch), thêm <B>ngày nghỉ</B> (lễ, Tết: từ ngày – đến ngày, kèm tên; không chấm công, không tính công chuẩn, không tính vắng). Đặt <B>giờ bắt đầu / kết thúc</B> của ca sáng, ca chiều và khung <B>cho phép chấm sớm / muộn</B> (± 15, 30, 45 hoặc 60 phút); ô bên cạnh hiện ngay các khung Vào / Ra. Khai báo <B>IP wifi văn phòng</B>: mở Cài đặt bằng máy đang dùng wifi công ty rồi bấm <B>Thêm IP này</B>. Để trống thì chấm từ mạng nào cũng được.</p>
      </>
    ),
  },
  {
    id: "meo",
    title: "Mẹo và câu hỏi thường gặp",
    body: (
      <Bullets>
        <li><B>Tồn kho không thay đổi sau khi lập phiếu?</B> Phiếu đang ở trạng thái Nháp. Mở phiếu và bấm Xác nhận.</li>
        <li><B>Lập sai phiếu đã xác nhận?</B> Dùng Đảo ngược phiếu rồi lập lại phiếu đúng; không cần xoá.</li>
        <li><B>Đơn giá xuất kho không đúng giá mong muốn?</B> Kiểm tra hạng của khách và ba mức giá của sản phẩm.</li>
        <li><B>Không thấy một khách hàng?</B> Tài khoản Nhân viên chỉ thấy khách được phân công cho mình hoặc do mình tạo. Nhờ quản trị viên phân công lại.</li>
        <li><B>Bị đưa về trang đăng nhập?</B> Phiên đăng nhập đã hết hạn hoặc mật khẩu vừa được đặt lại; hãy đăng nhập lại.</li>
        <li><B>Không thấy một menu?</B> Vai trò của bạn không được dùng chức năng đó.</li>
      </Bullets>
    ),
  },
];

export default function GuidePage() {
  const can = useCan();
  const sections = SECTIONS.filter((section) => !section.module || can(section.module));

  return (
    <>
      <PageHeader title="Hướng dẫn sử dụng" description="Cách dùng từng chức năng của hệ thống, theo đúng quyền của tài khoản bạn." />
      <div className="grid items-start gap-6 lg:grid-cols-[220px_minmax(0,1fr)]">
        <nav aria-label="Mục lục" className="lg:sticky lg:top-20">
          <Card className="gap-0 p-3">
            <p className="px-2 pb-2 text-xs font-medium tracking-wide text-muted-foreground uppercase">Mục lục</p>
            <ol className="grid gap-0.5 text-sm">
              {sections.map((section, index) => (
                <li key={section.id}>
                  <a
                    href={`#${section.id}`}
                    className="flex gap-2 rounded-md px-2 py-1.5 text-muted-foreground hover:bg-muted hover:text-foreground"
                  >
                    <span className="w-5 shrink-0 text-right tabular-nums">{index + 1}.</span>
                    <span>{section.title}</span>
                  </a>
                </li>
              ))}
            </ol>
          </Card>
        </nav>
        <div className="grid gap-4">
          {sections.map((section, index) => (
            <Card key={section.id} id={section.id} className="scroll-mt-20 gap-3 p-5">
              <div className="flex flex-wrap items-center gap-2">
                <h2 className="text-lg font-semibold">
                  {index + 1}. {section.title}
                </h2>
                {section.module && !canAccess("employee", section.module) && (
                  <Badge variant="secondary">{canAccess("manager", section.module) ? "Quản lý, Quản trị" : "Chỉ quản trị"}</Badge>
                )}
              </div>
              <div className="grid gap-2.5 text-sm leading-relaxed text-muted-foreground">{section.body}</div>
            </Card>
          ))}
          <p className="text-center text-sm text-muted-foreground">
            Cần trợ giúp thêm? Liên hệ quản trị viên hệ thống. <Link to="/tai-khoan" className="text-primary hover:underline">Đổi mật khẩu của bạn</Link>
          </p>
        </div>
      </div>
    </>
  );
}

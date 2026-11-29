-- Bảng quy trình trong chiến lược + quy trình tìm kiếm khách hàng mẫu cho tab Sale. Chỉ thêm bảng mới.
CREATE TABLE `strategy_steps` (
	`id` integer PRIMARY KEY NOT NULL,
	`strategy_id` integer NOT NULL,
	`title` text NOT NULL,
	`description` text,
	`timing` text,
	`output` text,
	`npp_note` text,
	`dealer_note` text,
	`retail_note` text,
	`optional` integer DEFAULT false NOT NULL,
	`sort_order` integer DEFAULT 0 NOT NULL,
	`created_at` text DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')) NOT NULL,
	`updated_at` text DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')) NOT NULL,
	FOREIGN KEY (`strategy_id`) REFERENCES `strategies`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE INDEX `strategy_steps_strategy_idx` ON `strategy_steps` (`strategy_id`,`sort_order`);--> statement-breakpoint
INSERT INTO `strategy_steps` (`strategy_id`, `sort_order`, `title`, `description`, `timing`, `output`, `npp_note`, `dealer_note`, `retail_note`, `optional`)
SELECT id, 10, 'Liên hệ & thu thập thông tin', 'Gọi điện hoặc nhắn Zalo cho khách vừa để lại thông tin; giới thiệu công ty và sản phẩm phù hợp; hỏi nhu cầu: sản phẩm quan tâm, số lượng dự kiến, khu vực, hình thức kinh doanh.', 'Trong 24 giờ kể từ khi có thông tin khách', 'Hồ sơ trong Khách tiềm năng: tên, SĐT, địa chỉ, nguồn, nhu cầu.', NULL, NULL, NULL, 0 FROM `strategies` WHERE `name` = 'Sale' ORDER BY id LIMIT 1;
--> statement-breakpoint
INSERT INTO `strategy_steps` (`strategy_id`, `sort_order`, `title`, `description`, `timing`, `output`, `npp_note`, `dealer_note`, `retail_note`, `optional`)
SELECT id, 20, 'Đánh giá & phân loại khách hàng', 'Sale tự đánh giá khách thuộc loại nào theo nhu cầu và quy mô; cập nhật Loại khách và Mức độ tiềm năng trong Khách tiềm năng.', 'Ngay sau cuộc gọi đầu tiên', 'Khách được gán loại NPP / Đại lý / Khách lẻ và mức tiềm năng.', 'Có kho, hệ thống đại lý hoặc độ phủ theo khu vực; mua số lượng lớn để phân phối lại.', 'Có cửa hàng / điểm bán; mua để bán lại cho người dùng.', 'Mua để sử dụng (nhà ở, công trình nhỏ); số lượng ít.', 0 FROM `strategies` WHERE `name` = 'Sale' ORDER BY id LIMIT 1;
--> statement-breakpoint
INSERT INTO `strategy_steps` (`strategy_id`, `sort_order`, `title`, `description`, `timing`, `output`, `npp_note`, `dealer_note`, `retail_note`, `optional`)
SELECT id, 30, 'Gửi mẫu khi khách xin', 'Xác nhận sản phẩm, số lượng mẫu và địa chỉ nhận; lập phiếu Xuất kho cho khách.', 'Trong 1–2 ngày làm việc sau khi khách yêu cầu', 'Phiếu xuất kho mẫu đã xác nhận; khách đã nhận mẫu.', 'Miễn phí.', 'Tính theo giá đại lý.', 'Tính theo giá khách lẻ.', 0 FROM `strategies` WHERE `name` = 'Sale' ORDER BY id LIMIT 1;
--> statement-breakpoint
INSERT INTO `strategy_steps` (`strategy_id`, `sort_order`, `title`, `description`, `timing`, `output`, `npp_note`, `dealer_note`, `retail_note`, `optional`)
SELECT id, 40, 'Gọi lấy đánh giá mẫu', 'Sale gọi điện hỏi khách đánh giá chất lượng mẫu, giá và nhu cầu đặt hàng; giải đáp thắc mắc.', '2 ngày sau khi giao mẫu', 'Đánh giá của khách được ghi vào ghi chú Khách tiềm năng.', NULL, NULL, NULL, 0 FROM `strategies` WHERE `name` = 'Sale' ORDER BY id LIMIT 1;
--> statement-breakpoint
INSERT INTO `strategy_steps` (`strategy_id`, `sort_order`, `title`, `description`, `timing`, `output`, `npp_note`, `dealer_note`, `retail_note`, `optional`)
SELECT id, 50, 'Liên hệ lại để chốt', 'Nếu khách chưa quyết định: liên hệ lại, nhắc chính sách / ưu đãi, xử lý băn khoăn.', 'Khoảng 3 ngày sau cuộc gọi đánh giá', 'Khách chốt đơn, hoặc đóng hồ sơ "Không thành công" kèm lý do.', NULL, NULL, NULL, 1 FROM `strategies` WHERE `name` = 'Sale' ORDER BY id LIMIT 1;
--> statement-breakpoint
INSERT INTO `strategy_steps` (`strategy_id`, `sort_order`, `title`, `description`, `timing`, `output`, `npp_note`, `dealer_note`, `retail_note`, `optional`)
SELECT id, 60, 'Chốt & ký hợp đồng', 'Thống nhất sản phẩm, giá, số lượng, giao hàng và thanh toán; ký hợp đồng.', 'Khi khách đồng ý mua', 'Hợp đồng đã ký; bấm "Thêm vào danh sách" để tạo khách hàng chính thức.', 'Hợp đồng nhà phân phối.', 'Hợp đồng đại lý.', 'Đơn hàng / hợp đồng mua bán.', 0 FROM `strategies` WHERE `name` = 'Sale' ORDER BY id LIMIT 1;

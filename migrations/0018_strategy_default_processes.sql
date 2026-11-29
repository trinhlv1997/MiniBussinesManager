-- Quy trình chuẩn 6 bước cho các tab chiến lược mặc định (ngoài Sale).
-- Chỉ thêm vào tab chưa có bước nào, nên không ghi đè quy trình Quản trị đã tự soạn. Không đụng dữ liệu khác.
INSERT INTO `strategy_steps` (`strategy_id`, `sort_order`, `title`, `description`, `timing`, `output`, `npp_note`, `dealer_note`, `retail_note`, `optional`)
SELECT s.id, 10, 'Xác nhận đơn & bàn giao', 'Gọi xác nhận đơn và thời gian giao; khi giao hướng dẫn lắp đặt, sử dụng và chính sách bảo hành.', 'Trong ngày giao hàng', 'Khách nhận đủ hàng, biết cách sử dụng và chính sách bảo hành.', NULL, NULL, NULL, 0 FROM `strategies` s
WHERE s.id = (SELECT id FROM `strategies` WHERE `name` = 'Chăm sóc khách hàng' ORDER BY id LIMIT 1)
  AND NOT EXISTS (SELECT 1 FROM `strategy_steps` x WHERE x.strategy_id = s.id);
--> statement-breakpoint
INSERT INTO `strategy_steps` (`strategy_id`, `sort_order`, `title`, `description`, `timing`, `output`, `npp_note`, `dealer_note`, `retail_note`, `optional`)
SELECT s.id, 20, 'Hỏi thăm sau bán', 'Gọi hỏi chất lượng sản phẩm, tốc độ bán / sử dụng; ghi phản hồi vào ghi chú khách hàng.', '3–7 ngày sau khi giao hàng', 'Phản hồi của khách được ghi vào ghi chú khách hàng.', 'Trao đổi tốc độ phân phối, tồn kho tại NPP, nhu cầu hỗ trợ bán hàng.', 'Hỏi tình hình bán ra, mẫu trưng bày, nhu cầu nhập thêm.', 'Hỏi trải nghiệm sử dụng, hướng dẫn thêm nếu cần.', 0 FROM `strategies` s
WHERE s.id = (SELECT id FROM `strategies` WHERE `name` = 'Chăm sóc khách hàng' ORDER BY id LIMIT 1)
  AND (SELECT COUNT(*) FROM `strategy_steps` x WHERE x.strategy_id = s.id) = 1;
--> statement-breakpoint
INSERT INTO `strategy_steps` (`strategy_id`, `sort_order`, `title`, `description`, `timing`, `output`, `npp_note`, `dealer_note`, `retail_note`, `optional`)
SELECT s.id, 30, 'Xử lý phản hồi / khiếu nại', 'Tiếp nhận, tạo Công việc giao người phụ trách; đổi trả / bảo hành theo chính sách; báo lại kết quả cho khách.', 'Phản hồi khách trong 24 giờ, xử lý xong trong 3 ngày làm việc', 'Khiếu nại được đóng, khách xác nhận đã xử lý.', NULL, NULL, NULL, 0 FROM `strategies` s
WHERE s.id = (SELECT id FROM `strategies` WHERE `name` = 'Chăm sóc khách hàng' ORDER BY id LIMIT 1)
  AND (SELECT COUNT(*) FROM `strategy_steps` x WHERE x.strategy_id = s.id) = 2;
--> statement-breakpoint
INSERT INTO `strategy_steps` (`strategy_id`, `sort_order`, `title`, `description`, `timing`, `output`, `npp_note`, `dealer_note`, `retail_note`, `optional`)
SELECT s.id, 40, 'Chăm sóc định kỳ', 'Liên hệ theo chu kỳ của từng loại khách; báo sản phẩm mới, chương trình ưu đãi; ghi lại nội dung đã trao đổi.', 'Theo chu kỳ từng loại khách', 'Ghi chú chăm sóc định kỳ trên hồ sơ khách hàng.', 'Hằng tháng: họp / gọi đánh giá doanh số và kế hoạch tháng tới.', '2 tuần / lần: hỏi nhu cầu nhập hàng, báo khuyến mãi.', 'Dịp lễ, Tết: gửi lời chúc và ưu đãi.', 0 FROM `strategies` s
WHERE s.id = (SELECT id FROM `strategies` WHERE `name` = 'Chăm sóc khách hàng' ORDER BY id LIMIT 1)
  AND (SELECT COUNT(*) FROM `strategy_steps` x WHERE x.strategy_id = s.id) = 3;
--> statement-breakpoint
INSERT INTO `strategy_steps` (`strategy_id`, `sort_order`, `title`, `description`, `timing`, `output`, `npp_note`, `dealer_note`, `retail_note`, `optional`)
SELECT s.id, 50, 'Bán thêm & xin giới thiệu', 'Giới thiệu sản phẩm mới / bổ sung; đề nghị khách giới thiệu người quen (nhập vào Khách tiềm năng với nguồn "Giới thiệu").', 'Khi có sản phẩm mới hoặc chương trình ưu đãi', 'Đơn hàng mới hoặc khách tiềm năng mới từ giới thiệu.', NULL, NULL, NULL, 1 FROM `strategies` s
WHERE s.id = (SELECT id FROM `strategies` WHERE `name` = 'Chăm sóc khách hàng' ORDER BY id LIMIT 1)
  AND (SELECT COUNT(*) FROM `strategy_steps` x WHERE x.strategy_id = s.id) = 4;
--> statement-breakpoint
INSERT INTO `strategy_steps` (`strategy_id`, `sort_order`, `title`, `description`, `timing`, `output`, `npp_note`, `dealer_note`, `retail_note`, `optional`)
SELECT s.id, 60, 'Đánh giá & giữ chân khách', 'Rà soát khách lâu không mua và nguyên nhân; đề xuất chính sách giữ chân hoặc nâng hạng.', 'Cuối mỗi quý', 'Danh sách khách cần giữ chân và đề xuất được duyệt.', 'Xem xét chiết khấu, hỗ trợ marketing tại khu vực.', 'Xét nâng lên NPP nếu doanh số đạt.', 'Mời làm đại lý nếu mua thường xuyên, số lượng lớn.', 0 FROM `strategies` s
WHERE s.id = (SELECT id FROM `strategies` WHERE `name` = 'Chăm sóc khách hàng' ORDER BY id LIMIT 1)
  AND (SELECT COUNT(*) FROM `strategy_steps` x WHERE x.strategy_id = s.id) = 5;
--> statement-breakpoint
INSERT INTO `strategy_steps` (`strategy_id`, `sort_order`, `title`, `description`, `timing`, `output`, `npp_note`, `dealer_note`, `retail_note`, `optional`)
SELECT s.id, 10, 'Lập kế hoạch tuyến', 'Chọn khu vực, lập danh sách cửa hàng cần ghé (từ Khách tiềm năng và khách hàng hiện có); tạo Công việc cho từng tuyến.', 'Đầu mỗi tuần', 'Lịch đi tuyến trong tuần được duyệt.', NULL, NULL, NULL, 0 FROM `strategies` s
WHERE s.id = (SELECT id FROM `strategies` WHERE `name` = 'Đi thị trường / Đại lý' ORDER BY id LIMIT 1)
  AND NOT EXISTS (SELECT 1 FROM `strategy_steps` x WHERE x.strategy_id = s.id);
--> statement-breakpoint
INSERT INTO `strategy_steps` (`strategy_id`, `sort_order`, `title`, `description`, `timing`, `output`, `npp_note`, `dealer_note`, `retail_note`, `optional`)
SELECT s.id, 20, 'Chuẩn bị tài liệu & mẫu', 'Mang catalog, bảng giá, hợp đồng mẫu, hàng mẫu trưng bày; lập phiếu Xuất kho cho hàng mẫu mang theo.', 'Trước ngày đi tuyến', 'Đủ tài liệu và mẫu; phiếu xuất kho mẫu đã xác nhận.', 'Chính sách phân phối, chiết khấu, khu vực phụ trách.', 'Bảng giá đại lý, chương trình khuyến mãi, kệ / mẫu trưng bày.', 'Bảng giá lẻ, tờ rơi để cửa hàng trưng bày.', 0 FROM `strategies` s
WHERE s.id = (SELECT id FROM `strategies` WHERE `name` = 'Đi thị trường / Đại lý' ORDER BY id LIMIT 1)
  AND (SELECT COUNT(*) FROM `strategy_steps` x WHERE x.strategy_id = s.id) = 1;
--> statement-breakpoint
INSERT INTO `strategy_steps` (`strategy_id`, `sort_order`, `title`, `description`, `timing`, `output`, `npp_note`, `dealer_note`, `retail_note`, `optional`)
SELECT s.id, 30, 'Ghé thăm & khảo sát', 'Gặp chủ cửa hàng, giới thiệu sản phẩm; khảo sát sản phẩm đang bán, giá đối thủ, khả năng nhập hàng.', 'Trong ngày đi tuyến', 'Mỗi điểm ghé có hồ sơ trong Khách tiềm năng kèm ghi chú khảo sát.', NULL, NULL, NULL, 0 FROM `strategies` s
WHERE s.id = (SELECT id FROM `strategies` WHERE `name` = 'Đi thị trường / Đại lý' ORDER BY id LIMIT 1)
  AND (SELECT COUNT(*) FROM `strategy_steps` x WHERE x.strategy_id = s.id) = 2;
--> statement-breakpoint
INSERT INTO `strategy_steps` (`strategy_id`, `sort_order`, `title`, `description`, `timing`, `output`, `npp_note`, `dealer_note`, `retail_note`, `optional`)
SELECT s.id, 40, 'Báo cáo cuối ngày', 'Cập nhật kết quả từng điểm: quan tâm hay chưa, mức tiềm năng, hẹn lần sau.', 'Cuối mỗi ngày đi tuyến', 'Khách tiềm năng được cập nhật; số điểm đã ghé / số điểm quan tâm.', NULL, NULL, NULL, 0 FROM `strategies` s
WHERE s.id = (SELECT id FROM `strategies` WHERE `name` = 'Đi thị trường / Đại lý' ORDER BY id LIMIT 1)
  AND (SELECT COUNT(*) FROM `strategy_steps` x WHERE x.strategy_id = s.id) = 3;
--> statement-breakpoint
INSERT INTO `strategy_steps` (`strategy_id`, `sort_order`, `title`, `description`, `timing`, `output`, `npp_note`, `dealer_note`, `retail_note`, `optional`)
SELECT s.id, 50, 'Theo dõi & chốt', 'Áp dụng quy trình tìm kiếm khách hàng (tab Sale): gửi mẫu, lấy đánh giá, liên hệ lại, chốt.', 'Trong 7 ngày sau khi ghé', 'Ký hợp đồng, hoặc đóng hồ sơ "Không thành công" kèm lý do.', 'Hợp đồng NPP: thống nhất khu vực và chỉ tiêu.', 'Hợp đồng đại lý và đơn nhập đầu tiên.', 'Đơn hàng lẻ.', 0 FROM `strategies` s
WHERE s.id = (SELECT id FROM `strategies` WHERE `name` = 'Đi thị trường / Đại lý' ORDER BY id LIMIT 1)
  AND (SELECT COUNT(*) FROM `strategy_steps` x WHERE x.strategy_id = s.id) = 4;
--> statement-breakpoint
INSERT INTO `strategy_steps` (`strategy_id`, `sort_order`, `title`, `description`, `timing`, `output`, `npp_note`, `dealer_note`, `retail_note`, `optional`)
SELECT s.id, 60, 'Hỗ trợ đại lý mới', 'Hỗ trợ trưng bày, đào tạo sản phẩm cho nhân viên cửa hàng, hỗ trợ bán đơn đầu; ghé lại sau 2 tuần.', '30 ngày đầu sau khi ký', 'Đại lý / NPP có đơn nhập lại trong 30 ngày.', 'Hỗ trợ NPP phát triển đại lý trong khu vực.', 'Kiểm tra trưng bày và tốc độ bán ra.', 'Không áp dụng.', 0 FROM `strategies` s
WHERE s.id = (SELECT id FROM `strategies` WHERE `name` = 'Đi thị trường / Đại lý' ORDER BY id LIMIT 1)
  AND (SELECT COUNT(*) FROM `strategy_steps` x WHERE x.strategy_id = s.id) = 5;
--> statement-breakpoint
INSERT INTO `strategy_steps` (`strategy_id`, `sort_order`, `title`, `description`, `timing`, `output`, `npp_note`, `dealer_note`, `retail_note`, `optional`)
SELECT s.id, 10, 'Lập kế hoạch tháng', 'Chọn sản phẩm trọng tâm, đối tượng, kênh (Facebook, TikTok, Zalo, Google), ngân sách và lịch livestream; đặt KPI số khách tiềm năng và chi phí / khách.', 'Tuần cuối của tháng trước', 'Kế hoạch tháng được duyệt: ngân sách, lịch nội dung, KPI.', 'Nội dung về chính sách phân phối, năng lực kho, khu vực.', 'Nội dung về lợi nhuận đại lý, chính sách nhập hàng.', 'Nội dung về công dụng sản phẩm, khuyến mãi, hướng dẫn sử dụng.', 0 FROM `strategies` s
WHERE s.id = (SELECT id FROM `strategies` WHERE `name` = 'Marketing (quảng cáo, livestream)' ORDER BY id LIMIT 1)
  AND NOT EXISTS (SELECT 1 FROM `strategy_steps` x WHERE x.strategy_id = s.id);
--> statement-breakpoint
INSERT INTO `strategy_steps` (`strategy_id`, `sort_order`, `title`, `description`, `timing`, `output`, `npp_note`, `dealer_note`, `retail_note`, `optional`)
SELECT s.id, 20, 'Sản xuất nội dung', 'Viết bài, quay video, thiết kế ảnh; kiểm tra giá và chính sách khớp bảng giá hiện hành.', 'Xong trước ngày đăng / chạy ít nhất 3 ngày', 'Nội dung được duyệt, sẵn sàng đăng.', NULL, NULL, NULL, 0 FROM `strategies` s
WHERE s.id = (SELECT id FROM `strategies` WHERE `name` = 'Marketing (quảng cáo, livestream)' ORDER BY id LIMIT 1)
  AND (SELECT COUNT(*) FROM `strategy_steps` x WHERE x.strategy_id = s.id) = 1;
--> statement-breakpoint
INSERT INTO `strategy_steps` (`strategy_id`, `sort_order`, `title`, `description`, `timing`, `output`, `npp_note`, `dealer_note`, `retail_note`, `optional`)
SELECT s.id, 30, 'Chạy quảng cáo', 'Chạy theo ngân sách; mỗi ngày xem chi phí và số khách để lại thông tin; tắt mẫu kém, tăng ngân sách mẫu tốt.', 'Theo lịch; xem số liệu hằng ngày', 'Số liệu ngày: chi phí, số khách để lại thông tin.', NULL, NULL, NULL, 0 FROM `strategies` s
WHERE s.id = (SELECT id FROM `strategies` WHERE `name` = 'Marketing (quảng cáo, livestream)' ORDER BY id LIMIT 1)
  AND (SELECT COUNT(*) FROM `strategy_steps` x WHERE x.strategy_id = s.id) = 2;
--> statement-breakpoint
INSERT INTO `strategy_steps` (`strategy_id`, `sort_order`, `title`, `description`, `timing`, `output`, `npp_note`, `dealer_note`, `retail_note`, `optional`)
SELECT s.id, 40, 'Livestream', 'Chuẩn bị kịch bản, sản phẩm, quà / ưu đãi; trong buổi live có người trực ghi lại số điện thoại khách.', 'Theo lịch livestream trong kế hoạch tháng', 'Danh sách khách để lại thông tin trong buổi live.', NULL, NULL, NULL, 0 FROM `strategies` s
WHERE s.id = (SELECT id FROM `strategies` WHERE `name` = 'Marketing (quảng cáo, livestream)' ORDER BY id LIMIT 1)
  AND (SELECT COUNT(*) FROM `strategy_steps` x WHERE x.strategy_id = s.id) = 3;
--> statement-breakpoint
INSERT INTO `strategy_steps` (`strategy_id`, `sort_order`, `title`, `description`, `timing`, `output`, `npp_note`, `dealer_note`, `retail_note`, `optional`)
SELECT s.id, 50, 'Chuyển khách cho Sale', 'Nhập khách vào Khách tiềm năng (nguồn = kênh quảng cáo, trạng thái Chưa liên hệ) và giao PIC; Sale liên hệ theo quy trình tab Sale.', 'Trong ngày khách để lại thông tin', 'Mọi khách từ quảng cáo đều có trong Khách tiềm năng và có PIC.', NULL, NULL, NULL, 0 FROM `strategies` s
WHERE s.id = (SELECT id FROM `strategies` WHERE `name` = 'Marketing (quảng cáo, livestream)' ORDER BY id LIMIT 1)
  AND (SELECT COUNT(*) FROM `strategy_steps` x WHERE x.strategy_id = s.id) = 4;
--> statement-breakpoint
INSERT INTO `strategy_steps` (`strategy_id`, `sort_order`, `title`, `description`, `timing`, `output`, `npp_note`, `dealer_note`, `retail_note`, `optional`)
SELECT s.id, 60, 'Đo lường & tối ưu', 'So sánh theo nguồn: số khách, tỷ lệ chuyển đổi, chi phí / khách, chi phí / khách chốt; điều chỉnh kế hoạch tháng sau.', 'Cuối mỗi tuần và cuối tháng', 'Báo cáo hiệu quả từng kênh và đề xuất điều chỉnh.', NULL, NULL, NULL, 0 FROM `strategies` s
WHERE s.id = (SELECT id FROM `strategies` WHERE `name` = 'Marketing (quảng cáo, livestream)' ORDER BY id LIMIT 1)
  AND (SELECT COUNT(*) FROM `strategy_steps` x WHERE x.strategy_id = s.id) = 5;
--> statement-breakpoint
INSERT INTO `strategy_steps` (`strategy_id`, `sort_order`, `title`, `description`, `timing`, `output`, `npp_note`, `dealer_note`, `retail_note`, `optional`)
SELECT s.id, 10, 'Nghiên cứu nhu cầu', 'Tổng hợp phản hồi khách, sản phẩm bán chạy / chậm (Báo cáo), sản phẩm đối thủ; đề xuất sản phẩm mới hoặc cải tiến.', 'Hằng quý', 'Danh sách đề xuất sản phẩm kèm số liệu.', 'Nhu cầu theo khu vực, sản phẩm có biên lợi nhuận tốt.', 'Sản phẩm dễ bán, giá cạnh tranh.', 'Tính năng, mẫu mã, giá phù hợp.', 0 FROM `strategies` s
WHERE s.id = (SELECT id FROM `strategies` WHERE `name` = 'Sản phẩm & nguồn hàng OEM' ORDER BY id LIMIT 1)
  AND NOT EXISTS (SELECT 1 FROM `strategy_steps` x WHERE x.strategy_id = s.id);
--> statement-breakpoint
INSERT INTO `strategy_steps` (`strategy_id`, `sort_order`, `title`, `description`, `timing`, `output`, `npp_note`, `dealer_note`, `retail_note`, `optional`)
SELECT s.id, 20, 'Tìm & đánh giá nhà cung cấp', 'Tìm ít nhất 3 nhà cung cấp / xưởng OEM; so sánh giá, chất lượng, số lượng đặt tối thiểu (MOQ), thời gian giao, chứng nhận.', '2–4 tuần', 'Bảng so sánh nhà cung cấp; chọn 1–2 đơn vị.', NULL, NULL, NULL, 0 FROM `strategies` s
WHERE s.id = (SELECT id FROM `strategies` WHERE `name` = 'Sản phẩm & nguồn hàng OEM' ORDER BY id LIMIT 1)
  AND (SELECT COUNT(*) FROM `strategy_steps` x WHERE x.strategy_id = s.id) = 1;
--> statement-breakpoint
INSERT INTO `strategy_steps` (`strategy_id`, `sort_order`, `title`, `description`, `timing`, `output`, `npp_note`, `dealer_note`, `retail_note`, `optional`)
SELECT s.id, 30, 'Làm mẫu & kiểm tra chất lượng', 'Đặt mẫu; kiểm tra chất lượng, an toàn điện, bao bì, nhãn mác; dùng thử thực tế.', 'Theo thời gian làm mẫu của xưởng', 'Mẫu đạt yêu cầu, có biên bản kiểm tra.', NULL, NULL, NULL, 0 FROM `strategies` s
WHERE s.id = (SELECT id FROM `strategies` WHERE `name` = 'Sản phẩm & nguồn hàng OEM' ORDER BY id LIMIT 1)
  AND (SELECT COUNT(*) FROM `strategy_steps` x WHERE x.strategy_id = s.id) = 2;
--> statement-breakpoint
INSERT INTO `strategy_steps` (`strategy_id`, `sort_order`, `title`, `description`, `timing`, `output`, `npp_note`, `dealer_note`, `retail_note`, `optional`)
SELECT s.id, 40, 'Định giá & thử thị trường', 'Tính giá vốn, xây 3 mức giá; gửi mẫu cho vài NPP / đại lý thân thiết lấy ý kiến.', '1–2 tuần', 'Bảng giá 3 mức và phản hồi thử thị trường.', 'Giá phân phối; gửi mẫu miễn phí lấy ý kiến.', 'Giá đại lý; gửi mẫu theo giá đại lý.', 'Giá khách lẻ niêm yết.', 0 FROM `strategies` s
WHERE s.id = (SELECT id FROM `strategies` WHERE `name` = 'Sản phẩm & nguồn hàng OEM' ORDER BY id LIMIT 1)
  AND (SELECT COUNT(*) FROM `strategy_steps` x WHERE x.strategy_id = s.id) = 3;
--> statement-breakpoint
INSERT INTO `strategy_steps` (`strategy_id`, `sort_order`, `title`, `description`, `timing`, `output`, `npp_note`, `dealer_note`, `retail_note`, `optional`)
SELECT s.id, 50, 'Đặt hàng sản xuất', 'Ký hợp đồng OEM (giá, số lượng, tiêu chuẩn, thời gian giao, bảo hành); theo dõi tiến độ sản xuất.', 'Theo hợp đồng OEM', 'Hợp đồng OEM đã ký và lịch giao hàng.', NULL, NULL, NULL, 0 FROM `strategies` s
WHERE s.id = (SELECT id FROM `strategies` WHERE `name` = 'Sản phẩm & nguồn hàng OEM' ORDER BY id LIMIT 1)
  AND (SELECT COUNT(*) FROM `strategy_steps` x WHERE x.strategy_id = s.id) = 4;
--> statement-breakpoint
INSERT INTO `strategy_steps` (`strategy_id`, `sort_order`, `title`, `description`, `timing`, `output`, `npp_note`, `dealer_note`, `retail_note`, `optional`)
SELECT s.id, 60, 'Nhập kho & ra mắt', 'Kiểm hàng khi nhận; lập phiếu Nhập kho; tạo sản phẩm với đủ 3 mức giá; bàn giao tài liệu cho Sale và Marketing.', 'Khi hàng về', 'Sản phẩm có trong danh mục, tồn kho đúng; Sale và Marketing có tài liệu bán hàng.', NULL, NULL, NULL, 0 FROM `strategies` s
WHERE s.id = (SELECT id FROM `strategies` WHERE `name` = 'Sản phẩm & nguồn hàng OEM' ORDER BY id LIMIT 1)
  AND (SELECT COUNT(*) FROM `strategy_steps` x WHERE x.strategy_id = s.id) = 5;

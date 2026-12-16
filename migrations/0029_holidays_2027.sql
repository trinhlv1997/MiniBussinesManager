-- Lịch nghỉ lễ, Tết năm 2027 cho chấm công (Cài đặt > Chấm công > Ngày nghỉ). Chỉ điền khi chưa có ngày nghỉ nào,
-- để không ghi đè lịch Admin đã tự khai báo. Các năm sau Admin tự thêm trong Cài đặt.
-- Nguồn: Bộ luật Lao động 2019 Điều 112; Tết Nguyên đán, Quốc khánh theo Thông báo 11483/TB-BNV (09/10/2026);
-- 24/11 theo Nghị quyết 28/2026/QH16; 27/7 theo Luật 52/2026/QH16 (hiệu lực 01/3/2027).
-- Công ty làm cả thứ 7 nên 01/5/2027 (thứ 7) là ngày nghỉ, không nghỉ bù.
UPDATE company_settings SET holidays = '[{"from":"2027-01-01","to":"2027-01-01","name":"Tết Dương lịch"},{"from":"2027-02-04","to":"2027-02-10","name":"Tết Nguyên đán Đinh Mùi"},{"from":"2027-04-16","to":"2027-04-16","name":"Giỗ Tổ Hùng Vương (10/3 âm lịch)"},{"from":"2027-04-30","to":"2027-05-01","name":"Ngày Giải phóng miền Nam và Quốc tế Lao động"},{"from":"2027-07-27","to":"2027-07-27","name":"Ngày Thương binh, liệt sĩ"},{"from":"2027-09-02","to":"2027-09-03","name":"Quốc khánh"},{"from":"2027-11-24","to":"2027-11-24","name":"Ngày Văn hóa Việt Nam"}]' WHERE holidays = '[]';

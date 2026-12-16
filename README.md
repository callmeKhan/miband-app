# TurnBand 0.1.1

Hiển thị chỉ dẫn từng chặng bằng tiếng Việt trên Xiaomi Smart Band 10. Gồm app Vela cho Band, công cụ thử kết nối từ Mac và app iOS thử nghiệm dùng MapKit cùng Core Location. Cài song song với HelloBand.

![Mô phỏng bốn màn hình TurnBand](Preview.png)

*Hình minh họa từ bản 0.1.0. Bản 0.1.1 thêm trạng thái phản hồi ngay sau nhãn TEST. Font, kích thước và dấu tiếng Việt có thể khác trên vòng.*

## 1. Cài RPK và thử màn hình

Dùng Mac có Node.js 22 trở lên và Xcode Command Line Tools. Mở Terminal tại thư mục TurnBand sau khi giải nén. CLI đóng gói sẵn. Nếu đang ở thư mục HelloBand, hãy chuyển sang thư mục mới để dùng lệnh demo.

```bash
bash band setup
shasum -a 256 -c SHA256SUMS
bash band inspect TurnBand.rpk
bash band selftest
```

Đồng bộ Mi Fitness rồi tạm tắt Bluetooth trong Cài đặt iPhone. Dùng lại cách kết nối đã thành công với HelloBand. Nếu Mac chưa kết nối được, trên Band chọn Settings → Connect new phone, giữ màn hình ghép đôi, chạy lại lệnh list. Dừng nếu Band yêu cầu reset. Thay địa chỉ mẫu bằng địa chỉ Bluetooth Classic của bạn. Nhập AuthKey khi Terminal hỏi. Không nhập khóa vào dòng lệnh, không đưa khóa lên GitHub.

```bash
export BAND_MAC="AA:BB:CC:DD:EE:FF"
bash band list --address "$BAND_MAC"
bash band install TurnBand.rpk --address "$BAND_MAC"
```

Nếu đang dùng v0.1.0, thoát TurnBand trên vòng trước khi cài. Gói mới giữ nguyên package `com.troy.turnband` và chứng chỉ, tăng versionCode lên 2. Xác nhận bằng `y` sau khi kiểm tra đúng thiết bị. Mở app, kiểm tra v0.1.1 ở màn hình chờ.

## 2. Kiểm tra truyền dữ liệu từ Mac

Giữ TurnBand ở màn hình chờ, giữ vòng sáng và **không nhấn Chạy thử**. Chạy lệnh sau từ thư mục mới.

```bash
bash band demo --address "$BAND_MAC"
```

Trong khoảng 20 giây, nếu nhận đủ 5 bước, vòng sẽ tự chuyển từ **320 m · Nguyễn Huệ** qua 120 m, 30 m, 35 m tới **Điểm đến mẫu**. Nhãn TEST cho biết RPK đã nhận chỉ dẫn. Mỗi dòng ACK #n trên Mac xác nhận một lượt trả lời hợp lệ. CLI trả mã thoát 1 khi nhận 0/5. Vẫn có thể thử truyền một chiều từ iPhone khi đã thấy TEST trên Band.

| Trên vòng | Ý nghĩa |
|---|---|
| DEMO 1/7 · 400 m | Mẫu cục bộ, bấm Tiếp theo để chuyển bước. Bấm Kết thúc ở bước 7 hoặc thoát rồi mở lại app để về màn hình chờ. |
| TEST RX | RPK đã nhận chỉ dẫn và đang chờ kết quả gửi phản hồi. |
| TEST OK | API trên Band báo gửi thành công. Đối chiếu số ACK trên Mac để biết có nhận được hay không. |
| TEST E204 hoặc E1006 | Hết thời gian chờ hoặc mất kết nối khi gửi phản hồi. |
| TEST ERR hoặc mã khác | Ghi lại nhãn hiển thị và các dòng RX trên Mac. |
| Chỉ hiện màn hình chờ | Kiểm tra app đang mở, kết nối và phiên bản RPK. |

Nếu nhận 0/5 dù đã thấy TEST, ghi lại nhãn cuối cùng và các dòng RX 20/... hoặc cho biết không có dòng RX. CLI chỉ in kết quả phân tích, không in nội dung phản hồi thô. Bài thử dùng dữ liệu mẫu và không bật GPS.

## 3. Thử iPhone

Cần iPhone iOS 17 trở lên, Xcode có SDK phù hợp và tài khoản Apple để ký app. Không cần cài thêm package Swift. Dùng iPhone thật để kiểm tra BLE.

1. Sau khi CLI kết thúc, ngắt Bluetooth Mac. Bật Bluetooth iPhone, kết nối lại Mi Fitness như khi dùng HelloBand để xác nhận Band vẫn được ghép đôi. Đóng hẳn Mi Fitness để tránh hai app cùng giữ kênh Bluetooth. Không hủy ghép đôi.
2. Chạy `open iOS/TurnBand.xcodeproj`. Chọn target TurnBand → Signing & Capabilities → Team. Nếu Xcode yêu cầu Bundle ID duy nhất, chỉ sửa ID của target iOS. Giữ nguyên package RPK. Chọn iPhone và Run. Bật Developer Mode nếu iOS yêu cầu.
3. Mở TurnBand trên vòng. Trong app iPhone, nhập AuthKey 32 ký tự hex của Band, chọn **Tìm Band**, cấp quyền Bluetooth và chọn đúng thiết bị. Khóa chỉ được dùng trong phiên. Nếu chưa thấy Band, kiểm tra kết nối iOS, tắt các ứng dụng khác đang dùng Band và thử lại.
4. Sau khi app đọc được danh sách RPK, nhấn **Gửi thử** trên iPhone. Kiểm tra Band hiển thị TEST, rẽ phải sau 35 m vào Lê Lợi. Dòng **Band xác nhận** nghĩa là RPK đã trả lời. Dòng **Đã gửi** chưa xác nhận hiển thị.
5. Cho phép vị trí chính xác khi dùng app. Chọn **Đi bộ**, nhập điểm đến gần, nhấn **Tìm** rồi chọn đúng kết quả. App bắt đầu tính đường ngay. Xem bản đồ trên iPhone và kiểm tra nhãn GPS trên vòng. Có thể thử tìm tuyến trên iPhone ngay cả khi chưa kết nối vòng.
6. Giữ cả hai app ở phía trước. Chạm Tắt rung hoặc Bật rung trên vòng. Khi kết thúc, nhấn **Kết thúc**, **Ngắt kết nối** trên iPhone rồi mở lại Mi Fitness.

Apple Maps cung cấp tuyến đi bộ và ô tô tùy khu vực và kết nối mạng. Chưa có chế độ xe máy hoặc đọc phiên Google Maps đang chạy. Bản này chủ động dừng dẫn đường khi app iPhone vào nền. Dữ liệu vị trí và từ khóa tìm kiếm được dùng với dịch vụ Apple Maps. Chỉ chỉ dẫn, khoảng cách, thời gian ước lượng và mã bước được gửi tới RPK.

## Cách đọc màn hình

- **DEMO** chạy mẫu trên Band. **TEST** nhận dữ liệu mẫu từ Mac hoặc iPhone. **GPS** nhận dữ liệu tuyến từ app iPhone.
- Số lớn là khoảng cách ước tính tới thao tác tiếp theo. Dòng cuối là quãng đường còn lại và số phút ước tính theo tỷ lệ chiều dài tuyến. Tên đường dài được rút gọn.
- Khi GPS kém, lệch tuyến hoặc không nhận dữ liệu trong hơn 18 giây, Band bỏ chỉ dẫn cũ. Khi lệch tuyến nhiều lần, iPhone thử tính lại đường.
- Hướng rẽ được suy ra từ chỉ dẫn văn bản và hình học tuyến. Vòng xuyến chỉ có biểu tượng chung. Sai số GPS, đường song song, giao lộ phức tạp và thời gian màn hình tắt có thể làm lỡ chỉ dẫn. Thử khi đứng yên rồi đi bộ ở nơi an toàn. Không dùng làm nguồn chỉ đường duy nhất.

## Kiểm thử và giới hạn

Đã build RPK dạng JSC, xác minh chữ ký và thử logic trang, giao thức SPP giả lập, phản hồi ứng dụng, xử lý mất tín hiệu. Bộ kiểm thử Swift dùng tọa độ tổng hợp để kiểm tra khoảng cách, hướng rẽ, lệch tuyến, đến đích và định dạng tin nhắn. Trên Band 10 M2459B1, firmware 3.2.1, bản 0.1.0 chạy được demo và CLI nhận 0/5 phản hồi. Bản 0.1.1 gửi đối tượng qua Interconnect, hiển thị kết quả gửi và hỗ trợ đọc phản hồi JSON bị mã hóa hai lần. Bản này chưa kiểm thử trên vòng thật hoặc build với SDK iOS. Kết nối BLE V2 trên iPhone vẫn cần xác minh.

Khi báo lỗi, chỉ cần model, phiên bản firmware, nhãn trên vòng, số phản hồi và lỗi đã ẩn thông tin riêng. Không gửi khóa, tọa độ, địa chỉ Bluetooth hay dữ liệu Mi Fitness.

## Build từ mã nguồn

```bash
cd app
npm ci
npm run key  # chỉ lần đầu
npm run build
cd ..
bash tests/route.sh  # cần swiftc
cd cli
npm ci --ignore-scripts
npm run check
npm test
npm run build
```

Gói tự build nằm trong app/dist. RPK đi kèm đã ký bằng chứng chỉ thử nghiệm. Khóa ký riêng không nằm trong ZIP. Khi chuyển sang chứng chỉ của bạn, có thể cần gỡ bản mẫu trước. Giữ riêng thư mục app/sign để ký các bản tiếp theo, tăng versionCode và versionName trong manifest. Khi thay gói trong thư mục gốc, tạo lại SHA256SUMS. Lệnh gỡ dưới đây chỉ dành cho TurnBand và yêu cầu xác nhận.

```bash
bash band uninstall com.troy.turnband --address "$BAND_MAC"
```

## Nguồn tham khảo

- [Xiaomi Vela Interconnect](https://iot.mi.com/vela/quickapp/en/features/network/interconnect.html) và [Geolocation](https://iot.mi.com/vela/quickapp/en/features/system/geolocation.html).
- [MapKit](https://developer.apple.com/documentation/mapkit/mkroute) dùng cho tuyến đường trên iPhone.
- [Freeband](https://github.com/cobanov/freeband/tree/b98aa777153f0cbec28ae76df379c3cdc3412b5c) cung cấp phần giao thức BLE V2 trong MiProtocol.swift, đã rút gọn và bổ sung đọc trường lặp. Xem [giấy phép MIT](iOS/FREEBAND-LICENSE.txt).
- Tham khảo giao thức [AstroBox](https://github.com/AstralSightStudios/AstroBox-NG-Module-Pb/blob/main/protos/xiaomi/wear_thirdparty_app.proto). CLI kế thừa mã từ [miband-hack](https://github.com/ptrinh/miband-hack). Xem [NOTICE](cli/NOTICE.md) và [AGPL](cli/LICENSE).

# TurnBand

Hiển thị chỉ dẫn từng chặng bằng tiếng Việt trên Xiaomi Smart Band 10. Gồm app Xiaomi Vela JS, CLI cài `.rpk` trực tiếp từ macOS qua Bluetooth Classic (RFCOMM) và app iOS thử nghiệm.

![Mô phỏng bốn màn hình TurnBand](Preview.png)

## Tested devices

| Device | Model | Firmware | Platform | Status |
|---|---|---|---|---|
| Xiaomi Smart Band 10 Global | M2459B1 | 3.2.1 | macOS Apple Silicon | 0.1.0: cài và demo được, CLI nhận 0/5 phản hồi |

Bản 0.1.1 và app iOS chưa kiểm thử trên thiết bị thật.

## Requirements

- macOS
- Node.js >= 22 (recommended 24)
- Xcode Command Line Tools
- Bluetooth MAC Address
- AuthKey (32 ký tự hex)
- App iOS: iPhone iOS 17 trở lên, Xcode, tài khoản Apple để ký app

## Get AuthKey (iPhone)

1. Sao chép `manifest.sqlite` và `manifest.sqlite-wal` từ thư mục sau trên iPhone:

```text
On My iPhone/Mi Fitness/MHWCahe/<user_id>/VirtualDevice_registerList/
```

2. Mở bản sao các file bằng VS Code và tìm `encrypt_key` hoặc `encryptKey`.
3. Xác định thông tin tương ứng với Mi Band đang sử dụng.

| Field | Format |
|---|---|
| AuthKey | 32 ký tự hex |
| Bluetooth MAC | `AA:BB:CC:DD:EE:FF` |

## Setup

```bash
xcode-select --install # Nếu chưa cài

bash band setup
bash band selftest
```

## Connect

1. Đồng bộ dữ liệu với Mi Fitness.
2. Tắt Bluetooth trên iPhone.
3. Trên Mi Band, chọn **Settings → Connect new phone** và xác nhận. Dừng nếu Band yêu cầu reset.
4. Bật Bluetooth trên MacBook.
5. Chạy lệnh kết nối và nhập AuthKey khi được yêu cầu.

```bash
export BAND_MAC="AA:BB:CC:DD:EE:FF"

bash band list --address "$BAND_MAC"
```

Có thể kiểm tra danh sách thiết bị đã ghép đôi với Mac bằng:

```bash
bash band devices
```

Nếu không thấy Band trong danh sách, sử dụng `--address` để kết nối trực tiếp.

## Install / Update

```bash
shasum -a 256 -c SHA256SUMS
bash band install TurnBand.rpk --address "$BAND_MAC"
```

Thoát TurnBand trên vòng trước khi cập nhật. Giữ nguyên package name và chứng chỉ ký, tăng `versionCode` khi cập nhật.

## Demo

Mở TurnBand, giữ ở màn hình chờ, **không nhấn Chạy thử**, rồi chạy:

```bash
bash band demo --address "$BAND_MAC"
```

Vòng tự chuyển qua 5 bước trong khoảng 20 giây. Mỗi `ACK #n` trên Mac là một phản hồi hợp lệ.

| Trên vòng | Ý nghĩa |
|---|---|
| DEMO | Mẫu chạy cục bộ trên Band |
| TEST RX | Đã nhận chỉ dẫn, đang gửi phản hồi |
| TEST OK | Band báo gửi phản hồi thành công |
| TEST E204 / E1006 | Hết thời gian chờ / mất kết nối khi phản hồi |
| GPS | Dữ liệu tuyến từ app iPhone |

## iPhone app

1. Ngắt Bluetooth trên Mac, kết nối lại Band với Mi Fitness (xem [Reconnect to iPhone](#reconnect-to-iphone)), rồi đóng hẳn Mi Fitness.
2. Chạy `open iOS/TurnBand.xcodeproj`, chọn Team ký app, chọn iPhone và Run.
3. Mở TurnBand trên vòng. Trên iPhone, nhập AuthKey, chọn **Tìm Band** và chọn đúng thiết bị.
4. Nhấn **Gửi thử**, kiểm tra vòng hiển thị TEST.
5. Cho phép vị trí chính xác, chọn **Đi bộ**, tìm và chọn điểm đến.
6. Khi xong, nhấn **Kết thúc**, **Ngắt kết nối** rồi mở lại Mi Fitness.

App dừng dẫn đường khi vào nền. GPS và hướng rẽ có thể sai, không dùng làm nguồn chỉ đường duy nhất.

## Uninstall

```bash
bash band uninstall com.troy.turnband --address "$BAND_MAC"
```

> Lệnh uninstall chưa được kiểm chứng trên thiết bị thật.

## Reconnect to iPhone

1. Ngắt kết nối Bluetooth với MacBook.
2. Bật Bluetooth trên iPhone.
3. Mở Mi Fitness và kết nối lại.
4. Nếu cần, chọn **Connect new phone** trên Mi Band và kết nối bằng cùng tài khoản Xiaomi.

> Không chọn Unpair hoặc Factory Reset để tránh mất dữ liệu.

## Build RPK

```bash
cd app
npm ci
npm run key # Chỉ chạy lần đầu
npm run build
```

Output: `app/dist/*.rpk`

## Build CLI

```bash
cd cli
npm ci --ignore-scripts
npm run check
npm test
npm run build
cd ..
bash band setup
```

Kiểm thử logic tuyến đường (cần `swiftc`): `bash tests/route.sh`

## Notes

- Không commit AuthKey, dữ liệu Mi Fitness hoặc thư mục `app/sign/`.
- Giữ lại chứng chỉ và private key để ký các phiên bản tiếp theo. Đổi chứng chỉ có thể cần gỡ bản cũ trước.
- Luôn build RPK với `--enable-jsc`.
- Khi thay `TurnBand.rpk`, tạo lại `SHA256SUMS`.

## Credits

- [Xiaomi Vela JS](https://iot.mi.com/vela/quickapp/)
- [MiBand Hack](https://github.com/ptrinh/miband-hack)
- [Freeband](https://github.com/cobanov/freeband/tree/b98aa777153f0cbec28ae76df379c3cdc3412b5c)
- [AstroBox](https://github.com/AstralSightStudios/AstroBox-NG-Module-Pb/blob/main/protos/xiaomi/wear_thirdparty_app.proto)
- [Gadgetbridge](https://gadgetbridge.org/)

## License

CLI sử dụng AGPL-3.0-or-later. Xem [NOTICE](cli/NOTICE.md) và [LICENSE](cli/LICENSE). Phần giao thức BLE trong app iOS lấy từ Freeband, [giấy phép MIT](iOS/FREEBAND-LICENSE.txt).

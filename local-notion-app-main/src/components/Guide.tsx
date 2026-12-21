
import {
  Keyboard,
  LayoutGrid,
  Timer,
  Link2,
  HardDrive,
  Sparkles,
} from 'lucide-react';

export function Guide() {
  return (
    <div className="guide-container">
      <h1>Hướng dẫn nhanh</h1>
      <p className="guide-subtitle">
        Không gian quản lý học tập, công việc và tri thức cá nhân chạy cục bộ siêu nhanh, đồng bộ real-time qua Firebase và lưu tài liệu/tệp nặng trên Google Drive.
      </p>

      <section className="guide-section">
        <h2><Keyboard size={18} /> 1. Phím tắt cần nhớ</h2>
        <table className="guide-table">
          <thead>
            <tr>
              <th>Phím tắt</th>
              <th>Tác dụng</th>
            </tr>
          </thead>
          <tbody>
            <tr>
              <td><kbd>Ctrl</kbd> + <kbd>Shift</kbd> + <kbd>K</kbd></td>
              <td>Mở hộp <strong>Bắt việc &amp; Ghi chú nhanh</strong> ở bất kỳ đâu (hoặc bấm nút ⚡ cạnh ô tìm kiếm)</td>
            </tr>
            <tr>
              <td><kbd>Ctrl</kbd> + <kbd>K</kbd></td>
              <td>Tìm kiếm nhanh tài liệu theo tiêu đề, tag và nội dung</td>
            </tr>
            <tr>
              <td><kbd>Ctrl</kbd> + <kbd>\</kbd></td>
              <td>Ẩn / hiện thanh Sidebar để mở rộng màn hình làm việc</td>
            </tr>
            <tr>
              <td><kbd>Esc</kbd></td>
              <td>Đóng hộp thoại (Cài đặt, Quick Capture) hoặc thoát chế độ Toàn màn hình Google Docs</td>
            </tr>
            <tr>
              <td><kbd>Ctrl</kbd> + <kbd>Z</kbd> / <kbd>Y</kbd> / <kbd>Del</kbd></td>
              <td>Hoàn tác, làm lại và xóa khối đang chọn trong <strong>Bảng trắng</strong></td>
            </tr>
          </tbody>
        </table>
      </section>

      <section className="guide-section">
        <h2><LayoutGrid size={18} /> 2. Tóm tắt các mục trên Sidebar</h2>
        <table className="guide-table">
          <thead>
            <tr>
              <th>Mục</th>
              <th>Chức năng chính</th>
            </tr>
          </thead>
          <tbody>
            <tr>
              <td><strong>Trang chủ</strong></td>
              <td>Chuỗi điểm danh 7 ngày, <strong>Đếm ngược Deadline/Kỳ thi</strong>, nhắc nhanh sinh nhật/liên lạc từ CRM, <em>Kế hoạch hôm nay</em> (có nút ▶ Focus ngay) và <em>Ghi chú nhanh</em>.</td>
            </tr>
            <tr>
              <td><strong>Công việc &amp; Tập trung</strong></td>
              <td>4 chế độ: <strong>Danh sách</strong> (ưu tiên Must/Should/Want, cảnh báo nếu &gt; 3 việc Must), <strong>Ma trận Eisenhower</strong> (kéo thả 4 ô Q1–Q4), <strong>Time Blocking</strong> (kéo việc &amp; thói quen vào khung giờ 06:00–23:00), và <strong>GitHub Issues</strong> (kéo issue từ repo public/private).</td>
            </tr>
            <tr>
              <td><strong>Nhật ký hằng ngày</strong></td>
              <td>Ghi tâm trạng, giờ ngủ, thang <strong>Năng lượng &amp; Stress (1–5)</strong>, <strong>Hộp thư Inbox</strong> (bấm <em>Thành việc</em> để đẩy sang Công việc) và nút <strong>🔒 Khóa E2EE</strong> mã hóa bài viết riêng tư.</td>
            </tr>
            <tr>
              <td><strong>Mục tiêu &amp; Thói quen</strong></td>
              <td>Quản lý <strong>Mảng cuộc sống (Life Areas)</strong>, tick thói quen tốt 7 ngày, theo dõi <strong>Bỏ thói quen xấu</strong> (đếm ngày kiêng) và thẻ <strong>Mục tiêu</strong> tự tổng hợp số việc, thói quen và phút Focus liên kết.</td>
            </tr>
            <tr>
              <td><strong>Bảng lịch</strong></td>
              <td>Chuyển đổi giữa <strong>Tháng / Tuần / Ngày</strong>; hiện sự kiện, mốc Countdown, tâm trạng nhật ký và cho phép kéo thả khối giờ công việc trực tiếp.</td>
            </tr>
            <tr>
              <td><strong>Quan hệ (CRM)</strong></td>
              <td>Lưu gia đình, bạn bè, mentor, CLB; tự nhắc <strong>sinh nhật sắp tới</strong> &amp; <strong>quá hạn hỏi thăm</strong>; ghi chuyện muốn hỏi lần tới và ghi chú riêng tư có mã hóa E2EE.</td>
            </tr>
            <tr>
              <td><strong>Bảng trắng (Sơ đồ)</strong></td>
              <td>Canvas vô cực (kéo mặt phẳng, cuộn chuột để zoom), vẽ khối/mũi tên/giấy dán Note (nhấp đúp để gõ chữ), xuất PNG/JSON và đồng bộ bản vẽ lên Google Drive.</td>
            </tr>
            <tr>
              <td><strong>Thống kê (Insights)</strong></td>
              <td>Biểu đồ <strong>Giấc ngủ ↔ Năng lượng &amp; Stress (14 ngày)</strong> kèm nhận xét tự động, phân bổ giờ Deep Work theo Mảng cuộc sống, bản đồ nhiệt 12 tuần và sức khỏe Mục tiêu.</td>
            </tr>
            <tr>
              <td><strong>Hồ sơ</strong></td>
              <td>Quản lý bảng điểm &amp; tính <strong>GPA</strong> theo học kỳ, giả lập điểm cuối kỳ, lưu thành tích và <strong>Két sắt mật khẩu</strong> mã hóa riêng.</td>
            </tr>
          </tbody>
        </table>
      </section>

      <section className="guide-section">
        <h2><Link2 size={18} /> 3. Tài liệu Google Docs &amp; Liên kết chéo [[...]]</h2>
        <ul>
          <li><strong>Nhúng nguyên trang Google Docs:</strong> Bấm <em>Tạo trang tài liệu</em> rồi chọn file từ Drive, dán link hoặc bấm <strong>Tạo Docs mới</strong> ngay trong web — tên trang sẽ tự đặt theo tên file.</li>
          <li><strong>Phân loại &amp; Tổ chức:</strong> Gắn loại đối tượng (📄 Tài liệu, 🎓 Môn học, 🚀 Dự án, 📚 Sách, 💡 Ý tưởng), gắn Mảng cuộc sống, tag, ghim trang hoặc tạo trang con lồng nhau ở Sidebar.</li>
          <li><strong>Liên kết hai chiều <code>[[Tên]]</code>:</strong> Gõ <code>[[Tên trang/người/mục tiêu/sơ đồ]]</code> trong Nhật ký, Ghi chú nhanh hoặc dòng tóm tắt trang để tạo chip nhảy nhanh; bấm nút <strong>Backlinks</strong> ở đầu trang để xem mọi nơi đang nhắc tới trang đó.</li>
        </ul>
      </section>

      <section className="guide-section">
        <h2><Timer size={18} /> 4. Focus Timer &amp; Cửa sổ nổi (kiểu Flocus)</h2>
        <ul>
          <li><strong>Thanh Focus góc dưới phải:</strong> Hỗ trợ <em>Pomodoro (25/5)</em>, <em>Animedoro (45/15)</em>, <em>Deep Work (60/10)</em>, <em>Bấm giờ</em> và <strong>âm thanh nền offline</strong> (Tiếng mưa, Brown/White noise, Quán cà phê).</li>
          <li><strong>Cửa sổ nổi khi mở web/app khác:</strong> Trên Chrome/Edge bấm <strong>Bật Cửa sổ nổi (PiP)</strong> để mở khung tương tác luôn nổi. Trên Firefox dùng <strong>Nổi trên mọi app (PiP)</strong> (bấm nút PiP của Firefox trên khung đồng hồ) hoặc <strong>Popup tương tác</strong> (nhấn <kbd>Alt</kbd> + <kbd>Space</kbd> → <em>Always on Top</em> trên Ubuntu).</li>
          <li><strong>Tự lưu thống kê:</strong> Hoàn thành phiên (hoặc bấm dấu ✓ sau ≥ 30 giây) sẽ tự cộng phút vào Insights và tăng số Pomodoro của công việc đang chọn.</li>
        </ul>
      </section>

      <section className="guide-section">
        <h2><HardDrive size={18} /> 5. Nút ⚙ Cài đặt, Lưu trữ lai &amp; Bảo mật</h2>
        <ul>
          <li><strong>Gộp gọn ở đáy Sidebar:</strong> Bấm nút <strong>⚙ Cài đặt</strong> để mở thẻ Hồ sơ, đăng nhập <strong>Firebase Auto Sync</strong> (đồng bộ real-time dữ liệu nhẹ) và khu vực <strong>Google Drive Backup &amp; Kho tệp</strong>.</li>
          <li><strong>Google Drive (15 GB):</strong> Lưu toàn bộ nội dung Google Docs, bản sao lưu JSON (<em>Sao lưu / Gộp về</em>), <em>Kho tệp nặng (PDF, Ảnh...)</em> và bản vẽ <em>Bảng trắng</em> để không chạm giới hạn dung lượng Firestore.</li>
          <li><strong>Mã hóa đầu-cuối (E2EE):</strong> Mã PIN riêng tư (AES-GCM 256-bit) bảo vệ Nhật ký khóa, ghi chú CRM và GitHub Token; bấm <em>Khóa phiên</em> hoặc tải lại trang sẽ tự xóa khóa khỏi bộ nhớ.</li>
        </ul>
      </section>

      <div className="guide-tip">
        <Sparkles size={16} />
        <span>
          Mẹo trên Firefox: nếu khung Google Docs nhúng yêu cầu đăng nhập lại, hãy bấm biểu tượng <strong>cái khiên</strong> bên trái thanh địa chỉ và tắt <em>Enhanced Tracking Protection</em> cho trang web này rồi bấm nút tải lại khung.
        </span>
      </div>
    </div>
  );
}

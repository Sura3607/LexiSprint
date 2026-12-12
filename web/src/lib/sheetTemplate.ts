/**
 * Self-contained LexiSprint Google Sheet CSV template (columns A:N)
 * and ready-to-copy Gemini vocabulary generation prompt.
 */

export const TEMPLATE_CSV_HEADERS = [
  'source_key',
  'term',
  'phonetic',
  'part_of_speech',
  'cefr_level',
  'category',
  'meaning_vi',
  'example_en',
  'example_vi',
  'scenario_json',
  'tiles_json',
  'note_vi',
  'status',
  'updated_at',
];

export const TEMPLATE_CSV_CONTENT = [
  TEMPLATE_CSV_HEADERS.join(','),
  'push-back-on,push back on,/pʊʃ bæk ɒn/,phrasal verb,B2,work,"phản đối nhẹ nhàng, đề nghị xem lại","I had to push back on the tight deadline during sprint planning.","Tôi phải đề nghị xem lại hạn chót quá gấp trong buổi lập kế hoạch sprint.","{""context"":""Sprint Planning"",""prompt"":""PM yêu cầu thêm tính năng lớn nhưng không dời deadline. Bạn nói sao?"",""options"":[""We should push back on the scope if the deadline cannot move."",""We should break down the coffee machine today."",""We should call off the entire company."",""We should run out of the meeting room.""],""answer_index"":0,""explanation"":""push back on = phản đối lịch sự / thương lượng lại yêu cầu chưa hợp lý.""}","[""We"",""had"",""to"",""push back on"",""the"",""tight"",""deadline.""]","Dùng rất tự nhiên khi thương lượng scope/deadline với PM hoặc khách hàng.",active,2026-12-12T00:00:00Z',
  'align-on,align on,/əˈlaɪn ɒn/,verb phrase,B2,work,"thống nhất chung về","Let us align on the API contract before writing any code.","Hãy thống nhất hợp đồng API trước khi bắt đầu viết code.","{""context"":""Design Review"",""prompt"":""Frontend và Backend cần chốt cấu trúc JSON trước khi làm. Bạn đề xuất sao?"",""options"":[""Let us align on the API contract first."",""Let us cut corners on the database."",""Let us drop out of the contract."",""Let us put off the internet.""],""answer_index"":0,""explanation"":""align on = thống nhất cùng quan điểm/kế hoạch giữa các thành viên.""}","[""Let us"",""align on"",""the"",""API contract"",""first.""]","Thường đi với danh từ như goals, priorities, timeline, API contract.",active,2026-12-12T00:00:00Z',
  'edge-case,edge case,/edʒ keɪs/,noun,B2,tech,"trường hợp biên, tình huống hiếm gặp","Always write unit tests for edge cases like empty inputs.","Luôn viết unit test cho các trường hợp biên như dữ liệu đầu vào rỗng.","{""context"":""Code Review"",""prompt"":""Bạn muốn nhắc đồng nghiệp kiểm tra trường hợp mảng rỗng hoặc null."",""options"":[""Did we handle the empty-input edge case?"",""Did we handle the bottle neck lunch?"",""Did we roll out the keyboard?"",""Did we narrow down the monitor?""],""answer_index"":0,""explanation"":""edge case = tình huống cực đoan/hiếm gặp dễ gây bug.""}","[""Did"",""we"",""handle"",""this"",""edge case?""]","Rất phổ biến trong review code, QA và thiết kế hệ thống.",active,2026-12-12T00:00:00Z',
  'meet-a-deadline,meet a deadline,/miːt ə ˈdedlaɪn/,collocation,B1+,work,"kịp hạn chót, hoàn thành đúng hạn","We worked overtime to meet the release deadline.","Chúng tôi đã làm thêm giờ để kịp hạn phát hành.","{""context"":""Team Standup"",""prompt"":""Bạn muốn xác nhận cả nhóm vẫn kịp tiến độ ra mắt tuần này."",""options"":[""We are on track to meet the deadline."",""We are on track to hit the ceiling."",""We are on track to break the clock."",""We are on track to lose the calendar.""],""answer_index"":0,""explanation"":""meet a deadline = hoàn thành đúng hạn (không dùng reach/catch deadline).""}","[""We"",""are"",""on track"",""to"",""meet"",""the deadline.""]","Collocation chuẩn: meet a deadline (kịp hạn), miss a deadline (trễ hạn).",active,2026-12-12T00:00:00Z',
].join('\n');

export const GEMINI_PROMPT_TEMPLATE = `Bạn là trợ lý tạo dữ liệu từ vựng tiếng Anh B1+–B2 (giao tiếp công việc/IT & đời sống) cho ứng dụng LexiSprint.
Khi tôi gửi danh sách từ hoặc cụm từ tiếng Anh, hãy xuất ra bảng/CSV đúng 14 cột theo thứ tự sau (không thêm bớt cột):

source_key | term | phonetic | part_of_speech | cefr_level | category | meaning_vi | example_en | example_vi | scenario_json | tiles_json | note_vi | status | updated_at

Quy tắc bắt buộc:
1. source_key: chữ thường, nối bằng dấu gạch ngang (ví dụ: push-back-on).
2. cefr_level: B1+ hoặc B2. category: work, tech, hoặc daily.
3. scenario_json: JSON hợp lệ 1 dòng gồm {"context":"...","prompt":"...","options":["A","B","C","D"],"answer_index":0,"explanation":"..."}.
4. tiles_json: mảng JSON 5–8 mảnh câu tiếng Anh ngắn (ví dụ: ["We","need","to","align on","the","scope."]).
5. status: luôn để "active". updated_at: thời gian UTC dạng ISO-8601 (ví dụ: 2026-12-13T00:00:00Z).

Hãy tạo trước 5 cụm từ/collocation hữu ích khi họp nhóm và báo cáo tiến độ!`;

export function downloadTemplateCSV(): void {
  const bom = '\uFEFF';
  const blob = new Blob([bom + TEMPLATE_CSV_CONTENT], {
    type: 'text/csv;charset=utf-8;',
  });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = 'lexisprint-template.csv';
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

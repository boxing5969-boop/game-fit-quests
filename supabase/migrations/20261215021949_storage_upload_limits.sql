-- 🔒 보안 5가지 ④ 파일 업로드 검증 — 회원이 올리는 저장소에 종류 · 크기 한도 (2026-12-15 대표님 「마이복서 153 앱에 이거 적용하자」 · 문서 90)
-- 12/15 점검: 한도가 없던 저장소 5곳 중 회원이 직접 올리는 곳은 avatars(공개 · 프로필 사진) · diet-photos(식단 사진).
--   한도가 없으면 사진 칸으로 큰 파일이나 사진이 아닌 파일(HTML · SVG 등)을 올려 공개 주소로 퍼뜨릴 수 있다.
--   지금 들어 있는 것: avatars 35개 전부 image/jpeg · 가장 큰 것 86KB(앱이 jpeg 로 줄여서 올림) ·
--   diet-photos 2개 image/jpeg 240KB · character-overlays 8개 image/png 168KB(관리자만 올림).
--   앱이 보내는 종류: avatars = image/jpeg(useAvatarUpload) · diet-photos = image/<확장자>(dietService) — 아래 목록 안.
-- 그대로 둔 곳: mission-videos(전체관리자만 올림) · site(서비스 롤만).
-- 되돌리기: update storage.buckets set file_size_limit = null, allowed_mime_types = null where id in ('avatars','diet-photos','character-overlays');

update storage.buckets
   set file_size_limit = 5242880,  -- 5MB
       allowed_mime_types = array['image/jpeg', 'image/png', 'image/webp']
 where id = 'avatars';

update storage.buckets
   set file_size_limit = 10485760,  -- 10MB
       allowed_mime_types = array['image/jpeg', 'image/png', 'image/webp', 'image/heic', 'image/heif', 'image/gif']
 where id = 'diet-photos';

update storage.buckets
   set file_size_limit = 5242880,  -- 5MB
       allowed_mime_types = array['image/png', 'image/webp', 'image/jpeg']
 where id = 'character-overlays';

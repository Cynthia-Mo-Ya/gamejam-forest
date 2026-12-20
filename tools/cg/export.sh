#!/bin/sh
# Launch from the repository root. Assumes a complete 24 fps capture.
set -eu
if [ -z "${FFMPEG:-}" ]; then
  FFMPEG=$(command -v ffmpeg || python3 -c 'import imageio_ffmpeg; print(imageio_ffmpeg.get_ffmpeg_exe())')
fi
frames=.work/cg/frames46
target="design/一腚要发柴-46秒.mp4"
for n in $(seq 0 1103); do
  test -s "$frames/$(printf '%05d' "$n").jpg" || { echo "Missing frame $n" >&2; exit 1; }
done
test -s .work/cg/mix46.wav
"$FFMPEG" -hide_banner -loglevel error -y -framerate 24 -i "$frames/%05d.jpg" -i .work/cg/mix46.wav \
  -vf 'scale=out_color_matrix=bt709:out_range=tv,format=yuv420p' \
  -c:v libx264 -threads 6 -crf 18 -maxrate 15M -bufsize 28M -preset medium -colorspace bt709 -color_primaries bt709 -color_trc bt709 \
  -c:a aac -b:a 224k -ar 48000 -t 46 -movflags +faststart \
  -metadata title='一腚要发柴' .work/cg/output.mp4
"$FFMPEG" -hide_banner -loglevel error -xerror -i .work/cg/output.mp4 -f null -
"$FFMPEG" -hide_banner -loglevel error -y -i .work/cg/output.mp4 -vn -c:a copy -movflags faststart .work/cg/opening.m4a
mv .work/cg/opening.m4a assets/cinematics/opening.m4a
mv .work/cg/output.mp4 "$target"
# Serve and package exactly the film that passed the full decode above.
cp "$target" .work/cg/opening.mp4
mv .work/cg/opening.mp4 assets/cinematics/opening.mp4
ls -lh "$target" assets/cinematics/opening.mp4

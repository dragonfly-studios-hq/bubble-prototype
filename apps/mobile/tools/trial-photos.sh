#!/bin/zsh
# TRIAL: the sample photos are Apple's, so they are not in this repo. This copies them from your own Mac and simulator.
cd "${0:A:h}/.." && mkdir -p assets/try
wall="/System/Library/Desktop Pictures/.thumbnails"
sim=(~/Library/Developer/CoreSimulator/Devices/*/data/Media/DCIM/100APPLE(N/om[1]))
put() {
  [[ -f "$2" ]] && sips -s format jpeg -Z 1300 "$2" --out "assets/try/$1.jpg" >/dev/null 2>&1 && return
  echo "No picture for $1 on this Mac, using the app icon."
  sips -s format jpeg assets/icon.png --out "assets/try/$1.jpg" >/dev/null
}
i=1
for name in "Big Sur Coastline" "Big Sur Road" "Big Sur Waters Edge" "Big Sur Shore Rocks" "Big Sur Mountains" "Big Sur Aerial" "Big Sur Night Grasses" "Big Sur Horizon" "Big Sur Night Succulents" "Catalina Coast" "Catalina Shoreline"; do
  put "s$i" "$wall/$name.heic"
  i=$((i + 1))
done
put falls "$sim[1]/IMG_0003.JPG"
put dune "$sim[1]/IMG_0001.JPG"
put disc "$wall/Big Sur Aerial.heic"
echo "Done. Start the app as usual and tap a bubble."

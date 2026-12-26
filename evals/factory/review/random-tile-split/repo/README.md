# Coast classifier

A small library used to evaluate the factory's reviewer. It trains a water and land classifier on image chips.

Chips are 256 by 256 pixels, cut from each Sentinel-2 scene on a 224-pixel stride, so each chip shares a 32-pixel strip with its neighbours. A chip id is `<scene>_r<row>_c<col>`, for example `T36SXA_r012_c034`.

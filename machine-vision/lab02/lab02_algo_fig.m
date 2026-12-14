r = run_lab02("live", 2, SaveArtifacts=true);
s = load(fullfile(r.outputFolder, "sample_1280x720_frames.mat"), "sample");

figure;
t = tiledlayout(1, 2, "TileSpacing", "compact");
nexttile;
imshow(s.sample{3}, [0 65]);
title("Абсолютная разность");
nexttile;
imshow(s.sample{4});
title("Маска при пороге 25");

exportgraphics(t, fullfile(r.outputFolder, "figure3.png"), "Resolution", 160);

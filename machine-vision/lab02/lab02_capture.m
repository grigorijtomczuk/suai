function result = lab02_capture(videoFormat, deviceID, frameCount, out)
% Capture adjacent frames through Image Acquisition Toolbox and macvideo.
cam = imaqhwinfo('macvideo',deviceID);
vid = videoinput('macvideo',deviceID,videoFormat);
camCleanup = onCleanup(@() releaseCamera(vid));
src = getselectedsource(vid);
disp(get(src));
vid.ReturnedColorSpace = 'YCbCr';
vid.FramesPerTrigger = frameCount;
vid.LoggingMode = 'memory';
vid.Timeout = 15;
triggerconfig(vid,'immediate');
sz = vid.VideoResolution;
w = sz(1);
h = sz(2);
thresholds = [15 25 35];
selected = 2;

fig = figure('Name','Детектирование движения', ...
    'NumberTitle','off','Color','white','Theme','light', ...
    'Position',[100 120 960 470]);
figCleanup = onCleanup(@() delete(fig));
layout = tiledlayout(fig,1,2,'TileSpacing','compact','Padding','compact');
ax = nexttile(layout);
live = imshow(zeros(h,w,'uint8'),'Parent',ax);
title(ax,'Видеопоток, канал Y');
ax = nexttile(layout);
maskView = imshow(false(h,w),'Parent',ax);
title(ax,'Маска движения, порог 25');
title(layout,sprintf('%s · %d × %d',cam.DeviceName,w,h));
drawnow;

cost = zeros(frameCount-1,1);
visual = zeros(frameCount-1,1);
area = zeros(frameCount-1,numel(thresholds));
backlog = zeros(frameCount,1);
stamp = zeros(frameCount,1);
frameID = zeros(frameCount,1);
warmup = min(30,floor(frameCount/4));
bestArea = -1;
start(vid);
for k = 1:frameCount
    [data,stamp(k),meta] = getdata(vid,1);
    frameID(k) = meta.FrameNumber;
    backlog(k) = vid.FramesAvailable;
    timer = tic;
    frame = data(:,:,1);
    if k > 1
        delta = imabsdiff(frame,previous);
        mask = delta > thresholds(selected);
        cost(k-1) = toc(timer);
        timer = tic;
        set(live,'CData',frame);
        set(maskView,'CData',mask);
        drawnow;
        visual(k-1) = toc(timer);
        area(k-1,:) = arrayfun(@(v) nnz(delta > v),thresholds);
        if k-1 > warmup && area(k-1,selected) > bestArea
            bestArea = area(k-1,selected);
            sample = {previous,frame,delta,mask};
            sampleFrame = k;
        end
    end
    previous = frame;
end
stop(vid);
assert(all(diff(stamp)>0),'Camera timestamps did not increase.');
used = (warmup+1):numel(cost);
interval = diff(stamp);
measured = interval(used);
period = median(measured);
result = struct('resolution',sz,'format',videoFormat,'frames',frameCount, ...
    'timestampFPS',1/period,'effectiveFPS',numel(measured)/sum(measured), ...
    'estimatedGaps',sum(max(0,round(measured/period)-1)), ...
    'frameNumberGaps',sum(max(0,diff(frameID)-1)), ...
    'maxIntervalMs',1e3*max(measured),'maxBacklog',max(backlog), ...
    'medianMs',1e3*median(cost(used)),'p95Ms',1e3*prctile(cost(used),95), ...
    'p95DisplayMs',1e3*prctile(visual(used),95), ...
    'p95CombinedMs',1e3*prctile(cost(used)+visual(used),95), ...
    'medianArea',100*median(area(used,:),1)/(w*h), ...
    'sampleArea',100*area(sampleFrame-1,:)/(w*h), ...
    'sampleFrame',sampleFrame);
set(live,'CData',sample{2});
set(maskView,'CData',sample{4});
drawnow;
prefix = fullfile(out,sprintf('sample_%dx%d',w,h));
exportgraphics(layout,[prefix '_preview.png'],'Resolution',150);
sampleFig = figure('Visible','off','Color','white','Theme','light', ...
    'Position',[100 100 1040 340]);
sampleCleanup = onCleanup(@() delete(sampleFig));
panel = tiledlayout(sampleFig,1,3,'TileSpacing','compact','Padding','compact');
ax = nexttile(panel);
imshow(sample{1},'Parent',ax); title(ax,'Предыдущий кадр');
ax = nexttile(panel);
imshow(sample{2},'Parent',ax); title(ax,'Текущий кадр');
ax = nexttile(panel);
imshow(sample{4},'Parent',ax); title(ax,'Маска, порог 25');
exportgraphics(panel,[prefix '_pair.png'],'Resolution',150);
save([prefix '_frames.mat'],'sample','stamp','frameID','backlog');
end

function releaseCamera(vid)
if isvalid(vid)
    stop(vid);
    delete(vid);
end
end

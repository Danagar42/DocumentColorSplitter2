// v3/worker.js
self.onmessage = function(e) {
    const { pageNum, imageData, width, height, tolerance } = e.data;
    const data = imageData.data;
    
    let colorPixels = 0;
    const colorThreshold = width * height * 0.0005;

    for (let i = 0; i < data.length; i += 4) {
        const r = data[i];
        const g = data[i + 1];
        const b = data[i + 2];

        const rgDiff = Math.abs(r - g);
        const rbDiff = Math.abs(r - b);
        const gbDiff = Math.abs(g - b);
        
        const maxDiff = Math.max(rgDiff, rbDiff, gbDiff);
        
        if (maxDiff > tolerance) {
            if ((r > 30 || g > 30 || b > 30) && (r < 240 || g < 240 || b < 240)) {
                colorPixels++;
                if (colorPixels > colorThreshold) {
                    self.postMessage({ pageNum, isColor: true });
                    return;
                }
            }
        }
    }
    
    self.postMessage({ pageNum, isColor: false });
};

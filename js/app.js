/** Guess the Drawing: canvas, recognition request, mascot speech bubble and video transitions */
(function () {
  'use strict';

  var config = window.APP_CONFIG || {};
  var apiUrl = config.apiUrl || '/api/guess';

  var VIDEO = {
    think: 'images/think.mp4',
    wavehanding: 'images/wavehanding.mp4',
    blinkeyes: 'images/blinkeyes.mp4'
  };

  var ANSWER_DELAY_MS = 5000;
  var BLINKEYES_CONFIDENCE_MIN = 0.65;
  var BLINKEYES_CHANCE = 0.55;

  var canvas = document.getElementById('canvas');
  var ctx = canvas.getContext('2d');

  function initCanvas() {
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    ctx.strokeStyle = '#000000';
    ctx.lineWidth = 10;
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
  }
  initCanvas();

  var drawing = false;
  var lastX = 0, lastY = 0;

  function getPos(e) {
    var rect = canvas.getBoundingClientRect();
    var clientX, clientY;
    if (e.touches && e.touches.length) {
      clientX = e.touches[0].clientX;
      clientY = e.touches[0].clientY;
    } else {
      clientX = e.clientX;
      clientY = e.clientY;
    }
    return {
      x: ((clientX - rect.left) / rect.width) * canvas.width,
      y: ((clientY - rect.top) / rect.height) * canvas.height
    };
  }

  function startDraw(e) {
    e.preventDefault();
    drawing = true;
    var pos = getPos(e);
    lastX = pos.x;
    lastY = pos.y;
  }

  function draw(e) {
    if (!drawing) return;
    e.preventDefault();
    var pos = getPos(e);
    ctx.beginPath();
    ctx.moveTo(lastX, lastY);
    ctx.lineTo(pos.x, pos.y);
    ctx.stroke();
    lastX = pos.x;
    lastY = pos.y;
  }

  function endDraw(e) {
    if (!drawing) return;
    if (e) e.preventDefault();
    drawing = false;
  }

  canvas.addEventListener('mousedown', startDraw);
  canvas.addEventListener('mousemove', draw);
  canvas.addEventListener('mouseup', endDraw);
  canvas.addEventListener('mouseleave', endDraw);
  canvas.addEventListener('touchstart', startDraw, { passive: false });
  canvas.addEventListener('touchmove', draw, { passive: false });
  canvas.addEventListener('touchend', endDraw, { passive: false });
  canvas.addEventListener('touchcancel', endDraw, { passive: false });

  var statusText = document.getElementById('statusText');
  var guessBtn = document.getElementById('guessBtn');
  var clearBtn = document.getElementById('clearBtn');
  var mainResult = document.getElementById('mainResult');
  var mainConf = document.getElementById('mainConf');
  var mainBar = document.getElementById('mainBar');
  var listEl = document.getElementById('list');
  var emptyEl = document.getElementById('empty');
  var speechBubble = document.getElementById('speechBubble');
  var speechText = document.getElementById('speechText');
  var videoA = document.getElementById('mascotVideoA');
  var videoB = document.getElementById('mascotVideoB');
  var currentFront = 0;
  var videoNextEnded = null;

  function getFrontVideo() {
    return currentFront === 0 ? videoA : videoB;
  }

  function getBackVideo() {
    return currentFront === 0 ? videoB : videoA;
  }

  function swapFrontBack() {
    if (!videoA || !videoB) return;
    videoA.classList.toggle('front', currentFront === 0);
    videoA.classList.toggle('back', currentFront !== 0);
    videoB.classList.toggle('front', currentFront === 1);
    videoB.classList.toggle('back', currentFront !== 1);
  }

  function playVideo(src, loop, onEnded) {
    var front = getFrontVideo();
    var back = getBackVideo();
    if (!front || !back) return;

    front.pause();
    videoNextEnded = onEnded || null;

    back.loop = !!loop;
    back.onended = function () {
      if (videoNextEnded) {
        var fn = videoNextEnded;
        videoNextEnded = null;
        fn();
      }
    };

    var backSrc = (back.src || '').split('?')[0];
    if (backSrc && (backSrc === src || backSrc.indexOf(src) !== -1 || backSrc.endsWith(src))) {
      back.currentTime = 0;
      back.play().catch(function () {});
      currentFront = 1 - currentFront;
      swapFrontBack();
      return;
    }

    function onBackReady() {
      back.removeEventListener('canplay', onBackReady);
      back.removeEventListener('loadeddata', onBackReady);
      back.currentTime = 0;
      back.play().catch(function () {});
      currentFront = 1 - currentFront;
      swapFrontBack();
    }

    back.addEventListener('canplay', onBackReady);
    back.addEventListener('loadeddata', onBackReady);
    back.src = src;
    back.load();
  }

  function showWavehanding() {
    playVideo(VIDEO.wavehanding, true);
  }

  var aiTips = [
    'Draw something and I will guess it.',
    'The AI model is like a well-read brain that has learned from many books and images.',
    'This drawing game AI looks at your picture and tries to guess what it is.',
    'Large models can write stories, translate, recognize images, and even chat.',
    'AI stands for Artificial Intelligence.',
    'The AI we use is developed by the Zhipu platform.',
    'AI does not truly think. It uses math and many examples to learn patterns.',
    'The clearer you draw, the better the AI can guess.',
    'A large model learns from a lot of data, just like a student learns many facts.',
    'AI can help with more tasks in the future, like being a helper or tutor.',
    'Computers learn to understand images using a process called computer vision.',
    'Deep learning uses many neurons in layers to extract features and recognize drawings.',
    'AI learns concepts instead of memorizing exact pictures.',
    'If the AI misses a guess, it is not bad. It may just need more examples.',
    'Multimodal models can handle both text and pictures.',
    'Training AI takes many computers and a lot of energy, so it is a team effort.',
    'AI does not have real eyes; it works with numbers and math.',
    'Every stroke becomes pixels, and the AI guesses based on those pixel patterns.',
    'There are many types of AI. This one is designed to understand images.',
    'AI keeps improving. Soon it might guess your drawing with just a few strokes.'
  ];
  var tipIndex = 0;
  var resultTimer = null;
  var RESULT_SHOW_MS = 6000;
  var isShowingResultInBubble = false;
  var lastWaveTime = {};

  function setSpeech(text, isResult) {
    if (!speechText) return;
    speechText.textContent = text || aiTips[0];
    if (speechBubble) {
      if (isResult) speechBubble.classList.add('saying-result');
      else speechBubble.classList.remove('saying-result');
    }
  }

  function startTipRotation() {
    isShowingResultInBubble = false;
  }

  function stopTipRotation() {
    isShowingResultInBubble = true;
  }

  function onWaveTimeUpdate() {
    var v = this;
    if (!v || !v.classList.contains('front')) return;
    var src = (v.src || '').split('?')[0];
    if (src.indexOf('wavehanding') === -1) return;
    if (isShowingResultInBubble) return;
    var t = v.currentTime;
    var last = lastWaveTime[v.id] || 0;
    if (t < last - 0.3) {
      tipIndex = (tipIndex + 1) % aiTips.length;
      setSpeech(aiTips[tipIndex], false);
    }
    lastWaveTime[v.id] = t;
  }

  function showResultInBubble(label) {
    isShowingResultInBubble = true;
    setSpeech('I think it is: ' + (label || '?'), true);
    if (resultTimer) clearTimeout(resultTimer);
    resultTimer = setTimeout(function () {
      resultTimer = null;
      setSpeech(aiTips[tipIndex], false);
      isShowingResultInBubble = false;
    }, RESULT_SHOW_MS);
  }

  var pendingResult = null;
  var guessStartTime = 0;

  function applyPendingResult() {
    if (!pendingResult) return;
    var res = pendingResult;
    pendingResult = null;

    mainResult.textContent = res.label || 'Unknown';
    var conf = res.confidence != null ? Math.round(res.confidence * 100) : 90;
    mainConf.textContent = conf > 0 ? 'Confidence: ' + conf + '%' : '';
    mainBar.style.width = Math.min(100, conf) + '%';
    emptyEl.style.display = 'none';
    if (mainBar.parentElement) mainBar.parentElement.style.display = 'none';
    listEl.innerHTML = (res.results || [res]).slice(0, 5).map(function (r, i) {
      var c = r.confidence != null ? Math.round(r.confidence * 100) : '';
      return '<div class="list-item"><span>' + (i + 1) + '. ' + (r.label || '') + '</span>' + (c ? '<span>' + c + '%</span>' : '') + '</div>';
    }).join('');

    showResultInBubble(res.label || '');

    var useBlinkeyes = (res.confidence >= BLINKEYES_CONFIDENCE_MIN) && (Math.random() < BLINKEYES_CHANCE);
    if (useBlinkeyes) {
      playVideo(VIDEO.blinkeyes, false, function () {
        showWavehanding();
      });
    } else {
      showWavehanding();
    }
  }

  function showResults(results) {
    if (!results || !results.length) return;
    var top = results[0];
    var conf = top.confidence != null ? top.confidence : 0.9;
    var label = top.label || 'Unknown';
    pendingResult = { label: label, confidence: conf, results: results };

    var elapsed = Date.now() - guessStartTime;
    if (elapsed >= ANSWER_DELAY_MS) {
      applyPendingResult();
    } else {
      setTimeout(applyPendingResult, ANSWER_DELAY_MS - elapsed);
    }
  }

  function fail(msg) {
    guessBtn.disabled = false;
    guessBtn.textContent = 'Guess';
    statusText.textContent = msg || 'No guess yet, try again.';
    mainResult.textContent = '?';
    mainConf.textContent = '';
    mainBar.style.width = '0%';
    listEl.innerHTML = '';
    if (emptyEl) emptyEl.style.display = 'block';
    setSpeech('No luck yet. Try drawing a bit clearer.', false);
    startTipRotation();
    showWavehanding();
  }

  function scheduleFail(msg) {
    var elapsed = Date.now() - guessStartTime;
    if (elapsed >= ANSWER_DELAY_MS) {
      fail(msg);
    } else {
      setTimeout(function () { fail(msg); }, ANSWER_DELAY_MS - elapsed);
    }
  }

  clearBtn.addEventListener('click', function () {
    initCanvas();
    mainResult.textContent = '?';
    mainConf.textContent = '';
    mainBar.style.width = '0%';
    listEl.innerHTML = '';
    if (emptyEl) emptyEl.style.display = 'block';
    statusText.textContent = 'Cleared. Draw another one!';
    setSpeech('Draw something and I will guess it.', false);
    startTipRotation();
    showWavehanding();
  });

  guessBtn.addEventListener('click', function () {
    guessBtn.disabled = true;
    guessBtn.textContent = 'Guessing...';
    statusText.textContent = 'AI is thinking...';
    isShowingResultInBubble = true;
    setSpeech('Let me think...', false);
    guessStartTime = Date.now();

    playVideo(VIDEO.think, false, function () {
      if (!pendingResult) showWavehanding();
    });

    var dataUrl = canvas.toDataURL('image/png');

    fetch(apiUrl, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ image: dataUrl })
    })
      .then(function (res) { return res.json(); })
      .then(function (data) {
        guessBtn.disabled = false;
        guessBtn.textContent = 'Guess';
        statusText.textContent = 'If it is wrong, erase and try again.';

        if (data.results && data.results.length) {
          showResults(data.results);
          return;
        }
        if (data.label) {
          showResults([{ label: data.label, confidence: data.confidence != null ? data.confidence : 0.9 }]);
          return;
        }
        if (data.error) {
          scheduleFail(data.error.message || data.error);
          return;
        }
        scheduleFail('Invalid response format.');
      })
      .catch(function (err) {
        scheduleFail('Network error: check backend is running and URL is correct.');
        console.error(err);
      });
  });

  statusText.textContent = 'When you are ready, click "Guess".';
  guessBtn.disabled = false;

  setSpeech(aiTips[0], false);
  isShowingResultInBubble = false;

  if (videoA) {
    videoA.src = VIDEO.wavehanding;
    videoA.loop = true;
    videoA.classList.add('front');
    videoA.classList.remove('back');
    if (videoB) {
      videoB.classList.add('back');
      videoB.classList.remove('front');
    }
    currentFront = 0;
    swapFrontBack();
    videoA.play().catch(function () {});
    videoA.addEventListener('timeupdate', onWaveTimeUpdate);
    if (videoB) videoB.addEventListener('timeupdate', onWaveTimeUpdate);
  }
})();

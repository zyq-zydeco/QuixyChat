const crypto = require('crypto');

const ALIYUN_ACCESS_KEY_ID = process.env.ALIYUN_ACCESS_KEY_ID;
const ALIYUN_ACCESS_KEY_SECRET = process.env.ALIYUN_ACCESS_KEY_SECRET;

function percentEncode(str) {
  if (!str) return '';
  const encode = encodeURIComponent(str);
  return encode
    .replace(/\!/g, '%21')
    .replace(/\'/g, '%27')
    .replace(/\(/g, '%28')
    .replace(/\)/g, '%29')
    .replace(/\*/g, '%2A');
}

function generateSignature(params, accessKeySecret) {
  const sortedParams = Object.keys(params).sort().map(key => {
    return `${percentEncode(key)}=${percentEncode(params[key])}`;
  }).join('&');

  const stringToSign = `GET&%2F&${percentEncode(sortedParams)}`;
  const hmac = crypto.createHmac('sha1', `${accessKeySecret}&`);
  return hmac.update(stringToSign).digest('base64');
}

async function callAliyunAPI(action, params) {
  if (!ALIYUN_ACCESS_KEY_ID || !ALIYUN_ACCESS_KEY_SECRET) {
    throw new Error('阿里云AccessKey未配置');
  }

  const timestamp = new Date().toISOString().replace(/[:-]/g, '').substring(0, 17) + 'Z';

  const commonParams = {
    AccessKeyId: ALIYUN_ACCESS_KEY_ID,
    Action: action,
    Format: 'JSON',
    RegionId: 'cn-shanghai',
    SignatureMethod: 'HMAC-SHA1',
    SignatureNonce: Date.now().toString() + Math.random().toString(36).substr(2, 9),
    SignatureVersion: '1.0',
    Timestamp: timestamp,
    Version: '2019-06-20',
    ...params
  };

  const signature = generateSignature(commonParams, ALIYUN_ACCESS_KEY_SECRET);

  const queryParams = new URLSearchParams({
    ...commonParams,
    Signature: signature
  });

  const endpoints = [
    'https://face.cn-shanghai.aliyuncs.com',
    'https://vision.cn-shanghai.aliyuncs.com',
    'https://vision.aliyuncs.com'
  ];

  let lastError = null;

  for (const endpoint of endpoints) {
    try {
      const url = `${endpoint}/?${queryParams.toString()}`;
      console.log(`尝试阿里云API端点: ${endpoint}`);

      const response = await fetch(url, {
        method: 'GET',
        headers: {
          'Content-Type': 'application/json'
        },
        signal: AbortSignal.timeout(10000)
      });

      if (response.ok) {
        const data = await response.json();
        console.log(`阿里云API成功响应: ${endpoint}`);
        return data;
      }

      const errorText = await response.text();
      console.error(`端点 ${endpoint} 响应错误: ${response.status} - ${errorText}`);
      lastError = new Error(`阿里云API调用失败: ${response.status} - ${errorText}`);
    } catch (error) {
      console.error(`端点 ${endpoint} 请求失败:`, error.message);
      lastError = error;
    }
  }

  throw lastError || new Error('所有阿里云API端点都不可用');
}

async function detectImage(imageBase64) {
  if (!imageBase64) {
    throw new Error('图片数据为空');
  }

  const base64Data = imageBase64.replace(/^data:image\/\w+;base64,/, '');

  const params = {
    ImageUrl: '',
    ImageData: base64Data
  };

  try {
    const result = await callAliyunAPI('DetectImage', params);
    return result;
  } catch (error) {
    console.error('图像检测API调用失败:', error);
    throw error;
  }
}

async function recognizeVehicle(imageBase64) {
  if (!imageBase64) {
    throw new Error('图片数据为空');
  }

  const base64Data = imageBase64.replace(/^data:image\/\w+;base64,/, '');

  const params = {
    ImageUrl: '',
    ImageData: base64Data,
    DataFormat: 'base64'
  };

  try {
    const result = await callAliyunAPI('RecognizeVehicle', params);
    return result;
  } catch (error) {
    console.error('车辆识别API调用失败:', error);
    throw error;
  }
}

async function detectLogo(imageBase64) {
  if (!imageBase64) {
    throw new Error('图片数据为空');
  }

  const base64Data = imageBase64.replace(/^data:image\/\w+;base64,/, '');

  const params = {
    ImageUrl: '',
    ImageData: base64Data
  };

  try {
    const result = await callAliyunAPI('DetectLogo', params);
    return result;
  } catch (error) {
    console.error('Logo检测API调用失败:', error);
    throw error;
  }
}

async function recognizeCar(imageBase64) {
  if (!imageBase64) {
    throw new Error('图片数据为空');
  }

  const base64Data = imageBase64.replace(/^data:image\/\w+;base64,/, '');

  const params = {
    ImageUrl: '',
    ImageData: base64Data
  };

  try {
    const result = await callAliyunAPI('RecognizeCar', params);
    return result;
  } catch (error) {
    console.error('车型识别API调用失败:', error);
    throw error;
  }
}

module.exports = {
  detectImage,
  recognizeVehicle,
  detectLogo,
  recognizeCar
};
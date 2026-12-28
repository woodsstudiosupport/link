#pragma once
#include <cstdint>
#include <string>
#include <deque>
struct __FlashStringHelper {};
#define F(s) reinterpret_cast<const __FlashStringHelper*>(s)
#define LED_BUILTIN 13
#define OUTPUT 1
#define HIGH 1
#define LOW 0
inline int ledPin=0;
inline void pinMode(int,int){}
inline void digitalWrite(int pin,int value){if(pin==LED_BUILTIN)ledPin=value;}
class TestSerial {
public:
  std::deque<char> input;
  std::string output;
  void begin(unsigned long){}
  int available()const{return int(input.size());}
  int read(){char c=input.front();input.pop_front();return c;}
  void print(const char* s){output+=s;}
  void print(char c){output+=c;}
  void print(const __FlashStringHelper* s){output+=reinterpret_cast<const char*>(s);}
  void println(const __FlashStringHelper* s){print(s);output+="\r\n";}
  void feed(const std::string& s){for(char c:s)input.push_back(c);}
};
extern TestSerial Serial;
